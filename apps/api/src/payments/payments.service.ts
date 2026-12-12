import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  NotificationChannel,
  PaymentOrderStatus,
  Prisma,
  RefundStatus,
  RegistrationStatus,
  TicketStatus,
  TransactionType,
} from '@prisma/client';
import { canTransitionRefundStatus } from '@mednexa/shared';
import * as crypto from 'node:crypto';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/auth.decorators';
import { NotificationsService } from '../notifications/notifications.module';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../prisma/prisma.module';
import { generateSignedQrToken } from '../registrations/registrations.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  verifyWebhookSignature(rawBody: string, signature?: string): boolean {
    if (process.env.PAYMENT_MODE !== 'razorpay') {
      return true; // Mock mode uses explicit simulate or dev webhook secret
    }
    if (!signature) return false;
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || 'mednexa-webhook-secret';
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  }

  /**
   * Idempotent webhook processor (Workflow B):
   * - Duplicate (provider, eventId) returns duplicate: true without re-issuing tickets/transactions.
   * - Pending payment never confirms registration or generates tickets.
   */
  async processWebhook(input: {
    provider: string;
    eventId: string;
    eventType: 'payment.captured' | 'payment.pending' | 'payment.failed';
    providerOrderId: string;
    providerPaymentId?: string;
    failureReason?: string;
    rawSignature?: string;
  }) {
    if (!this.verifyWebhookSignature(JSON.stringify(input), input.rawSignature)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const existingEvent = await this.prisma.webhookEvent.findUnique({
      where: { provider_eventId: { provider: input.provider, eventId: input.eventId } },
    });

    if (existingEvent) {
      return { duplicate: true, status: 'ALREADY_PROCESSED', eventId: input.eventId };
    }

    const outcome = await this.prisma.$transaction(async (tx) => {
      // Insert webhook record first to guarantee idempotency inside transaction
      await tx.webhookEvent.create({
        data: {
          provider: input.provider,
          eventId: input.eventId,
          eventType: input.eventType,
          payload: input as unknown as Prisma.InputJsonValue,
        },
      });

      const order = await tx.paymentOrder.findUnique({
        where: { providerOrderId: input.providerOrderId },
        include: {
          registration: {
            include: {
              attendees: true,
              conference: { include: { organization: true } },
              user: true,
            },
          },
        },
      });

      if (!order) {
        throw new NotFoundException(`PaymentOrder ${input.providerOrderId} not found`);
      }

      if (input.eventType === 'payment.pending') {
        const updatedOrder = await tx.paymentOrder.update({
          where: { id: order.id },
          data: { status: PaymentOrderStatus.PENDING },
        });
        return { duplicate: false, status: 'PENDING', order: updatedOrder, tickets: [] };
      }

      if (input.eventType === 'payment.failed') {
        const updatedOrder = await tx.paymentOrder.update({
          where: { id: order.id },
          data: {
            status: PaymentOrderStatus.FAILED,
            failureReason: input.failureReason || 'Payment declined by bank/UPI',
          },
        });
        return { duplicate: false, status: 'FAILED', order: updatedOrder, tickets: [] };
      }

      // payment.captured -> confirm registration, log immutable transaction, generate tickets & GST invoice
      if (order.status === PaymentOrderStatus.PAID) {
        return { duplicate: true, status: 'ALREADY_PAID', order, tickets: [] };
      }

      const paidOrder = await tx.paymentOrder.update({
        where: { id: order.id },
        data: {
          status: PaymentOrderStatus.PAID,
          providerPaymentId: input.providerPaymentId || `pay_${crypto.randomBytes(6).toString('hex')}`,
          paidAt: new Date(),
        },
      });

      await tx.transaction.create({
        data: {
          paymentOrderId: order.id,
          type: TransactionType.PAYMENT,
          amountInPaise: order.amountInPaise,
          providerRef: paidOrder.providerPaymentId,
        },
      });

      const reg = await tx.registration.update({
        where: { id: order.registrationId },
        data: {
          status: RegistrationStatus.CONFIRMED,
          confirmedAt: new Date(),
        },
      });

      const tickets = [];
      for (const att of order.registration.attendees) {
        const ticketNumber = `TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const t = await tx.ticket.create({
          data: {
            ticketNumber,
            registrationId: reg.id,
            attendeeId: att.id,
            conferenceId: reg.conferenceId,
            qrToken: generateSignedQrToken(ticketNumber),
            status: TicketStatus.ACTIVE,
          },
        });
        tickets.push(t);
      }

      const invoiceNumber = `INV-MNX-${new Date().getFullYear()}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const invoice = await tx.invoice.upsert({
        where: { registrationId: reg.id },
        update: {},
        create: {
          invoiceNumber,
          organizationId: reg.organizationId,
          registrationId: reg.id,
          buyerName: order.registration.user.fullName,
          buyerEmail: order.registration.user.email,
          sellerName: order.registration.conference.organization.name,
          sellerGstin: order.registration.conference.organization.gstin,
          taxableAmountInPaise: reg.taxableAmountInPaise,
          gstAmountInPaise: reg.gstAmountInPaise,
          totalAmountInPaise: reg.totalPayableInPaise,
        },
      });

      return {
        duplicate: false,
        status: 'PAID',
        order: paidOrder,
        tickets,
        invoice,
        user: order.registration.user,
        conferenceTitle: order.registration.conference.title,
        registrationNumber: reg.registrationNumber,
      };
    });

    if (outcome.status === 'PAID' && 'user' in outcome && outcome.user) {
      await this.notificationsService.sendNotification({
        userId: outcome.user.id,
        recipient: outcome.user.email,
        channel: NotificationChannel.EMAIL,
        template: 'PAYMENT_AND_TICKET_ISSUED',
        subject: `Ticket Issued: ${outcome.conferenceTitle}`,
        body: `Payment received for ${outcome.registrationNumber}. ${outcome.tickets.length} QR ticket(s) issued.`,
      });
    }

    return outcome;
  }

  async retryPaymentOrder(user: AuthenticatedUser, registrationId: string) {
    const reg = await this.prisma.registration.findUnique({
      where: { id: registrationId },
    });
    if (!reg) throw new NotFoundException('Registration not found');
    if (reg.userId !== user.userId) {
      throw new BadRequestException('Registration does not belong to you');
    }
    if (reg.status !== RegistrationStatus.PENDING_PAYMENT) {
      throw new BadRequestException(`Cannot retry payment in ${reg.status} status`);
    }

    return this.prisma.paymentOrder.create({
      data: {
        organizationId: reg.organizationId,
        registrationId: reg.id,
        provider: process.env.PAYMENT_MODE === 'razorpay' ? 'RAZORPAY' : 'MOCK_RAZORPAY',
        providerOrderId: `order_${crypto.randomBytes(8).toString('hex')}`,
        amountInPaise: reg.totalPayableInPaise,
        status: PaymentOrderStatus.CREATED,
      },
    });
  }

  async reviewRefundRequest(
    reviewer: AuthenticatedUser,
    refundRequestId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string,
  ) {
    const req = await this.prisma.refundRequest.findUnique({
      where: { id: refundRequestId },
      include: {
        registration: {
          include: {
            paymentOrders: { where: { status: PaymentOrderStatus.PAID }, take: 1 },
            user: true,
          },
        },
      },
    });
    if (!req) throw new NotFoundException('Refund request not found');
    await this.organizationsService.assertOrgMembership(reviewer, req.registration.organizationId);

    if (!canTransitionRefundStatus(req.status as any, decision as any)) {
      throw new BadRequestException(`Cannot transition refund from ${req.status} to ${decision}`);
    }

    if (decision === 'REJECTED') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const nextReq = await tx.refundRequest.update({
          where: { id: req.id },
          data: {
            status: RefundStatus.REJECTED,
            reviewedByUserId: reviewer.userId,
            reviewNotes: reviewNotes ?? 'Refund policy criteria not met',
          },
        });
        await tx.registration.update({
          where: { id: req.registrationId },
          data: { status: RegistrationStatus.CONFIRMED },
        });
        return nextReq;
      });

      await this.auditService.log({
        actorUserId: reviewer.userId,
        organizationId: req.registration.organizationId,
        entityType: 'RefundRequest',
        entityId: req.id,
        action: 'REFUND_REJECTED',
        details: { reviewNotes },
      });

      return updated;
    }

    // Approved -> execute refund, record immutable Transaction, revoke QR tickets & release seats
    const updated = await this.prisma.$transaction(async (tx) => {
      const providerRefundId = `rfnd_${crypto.randomBytes(6).toString('hex')}`;
      const completed = await tx.refundRequest.update({
        where: { id: req.id },
        data: {
          status: RefundStatus.COMPLETED,
          approvedAmount: req.requestedAmount,
          reviewedByUserId: reviewer.userId,
          reviewNotes: reviewNotes ?? 'Approved and refunded',
          providerRefundId,
          processedAt: new Date(),
        },
      });

      const paidOrder = req.registration.paymentOrders[0];
      if (paidOrder) {
        await tx.paymentOrder.update({
          where: { id: paidOrder.id },
          data: { status: PaymentOrderStatus.REFUNDED },
        });
        await tx.transaction.create({
          data: {
            paymentOrderId: paidOrder.id,
            type: TransactionType.REFUND,
            amountInPaise: req.requestedAmount,
            providerRef: providerRefundId,
          },
        });
      }

      await tx.registration.update({
        where: { id: req.registrationId },
        data: { status: RegistrationStatus.REFUNDED, cancelledAt: new Date() },
      });

      // Cancelled/refunded tickets MUST NOT be accepted at check-in
      await tx.ticket.updateMany({
        where: { registrationId: req.registrationId },
        data: { status: TicketStatus.REVOKED, revokedAt: new Date() },
      });

      await tx.ticketCategory.update({
        where: { id: req.registration.ticketCategoryId },
        data: { seatsReserved: { decrement: req.registration.quantity } },
      });

      return completed;
    });

    await this.auditService.log({
      actorUserId: reviewer.userId,
      organizationId: req.registration.organizationId,
      entityType: 'RefundRequest',
      entityId: req.id,
      action: 'REFUND_COMPLETED',
      details: { amountInPaise: req.requestedAmount },
    });

    await this.notificationsService.sendNotification({
      userId: req.registration.userId,
      recipient: req.registration.user.email,
      channel: NotificationChannel.EMAIL,
      template: 'REFUND_PROCESSED',
      subject: `Refund Processed: ${req.registration.registrationNumber}`,
      body: `Your refund of INR ${(req.requestedAmount / 100).toFixed(2)} has been processed.`,
    });

    return updated;
  }

  async getConferenceReconciliation(user: AuthenticatedUser, conferenceId: string) {
    const conf = await this.prisma.conference.findUnique({ where: { id: conferenceId } });
    if (!conf) throw new NotFoundException('Conference not found');
    await this.organizationsService.assertOrgMembership(user, conf.organizationId);

    const registrations = await this.prisma.registration.findMany({
      where: { conferenceId },
      include: {
        paymentOrders: true,
        refundRequests: true,
      },
    });

    let grossCollectedInPaise = 0;
    let gstCollectedInPaise = 0;
    let platformFeesInPaise = 0;
    let gatewayFeesInPaise = 0;
    let organizerNetInPaise = 0;
    let totalRefundedInPaise = 0;

    for (const r of registrations) {
      if (r.status === RegistrationStatus.CONFIRMED || r.status === RegistrationStatus.REFUND_REQUESTED) {
        grossCollectedInPaise += r.totalPayableInPaise;
        gstCollectedInPaise += r.gstAmountInPaise;
        platformFeesInPaise += r.platformFeeInPaise;
        gatewayFeesInPaise += r.gatewayFeeInPaise;
        organizerNetInPaise += r.organizerNetShareInPaise;
      }
      if (r.status === RegistrationStatus.REFUNDED) {
        totalRefundedInPaise += r.totalPayableInPaise;
      }
    }

    return {
      conferenceId,
      conferenceTitle: conf.title,
      totalRegistrations: registrations.length,
      confirmedCount: registrations.filter((r) => r.status === RegistrationStatus.CONFIRMED).length,
      pendingCount: registrations.filter((r) => r.status === RegistrationStatus.PENDING_PAYMENT).length,
      refundedCount: registrations.filter((r) => r.status === RegistrationStatus.REFUNDED).length,
      grossCollectedInPaise,
      gstCollectedInPaise,
      platformFeesInPaise,
      gatewayFeesInPaise,
      organizerNetInPaise,
      totalRefundedInPaise,
    };
  }
}
