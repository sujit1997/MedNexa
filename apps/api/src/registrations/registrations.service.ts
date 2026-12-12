import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttendeeCategory,
  ConferenceStatus,
  NotificationChannel,
  PaymentOrderStatus,
  PlatformRole,
  Prisma,
  RefundStatus,
  RegistrationStatus,
  TicketStatus,
} from '@prisma/client';
import { calculateRegistrationPricing } from '@mednexa/shared';
import * as crypto from 'node:crypto';
import * as QRCode from 'qrcode';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/auth.decorators';
import { NotificationsService } from '../notifications/notifications.module';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../prisma/prisma.module';

export function generateSignedQrToken(ticketNumber: string): string {
  const secret = process.env.QR_SIGNING_SECRET || 'mednexa-dev-qr-hmac-secret-change-in-production';
  const nonce = crypto.randomBytes(6).toString('hex');
  const payload = `${ticketNumber}.${nonce}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 16);
  return `MNX-${payload}-${sig}`;
}

export function verifyQrTokenSignature(token: string): boolean {
  if (!token.startsWith('MNX-')) return false;
  const parts = token.slice(4).split('-');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const secret = process.env.QR_SIGNING_SECRET || 'mednexa-dev-qr-hmac-secret-change-in-production';
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 16);
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

@Injectable()
export class RegistrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
    private readonly organizationsService: OrganizationsService,
  ) {}

  async createRegistration(
    user: AuthenticatedUser,
    input: {
      conferenceId: string;
      ticketCategoryId: string;
      quantity: number;
      couponCode?: string;
      isAssociationMember?: boolean;
      consentAccepted: boolean;
      attendees: {
        fullName: string;
        email: string;
        mobile: string;
        category: AttendeeCategory;
        institution?: string;
        medicalRegistrationNo?: string;
        specialty?: string;
      }[];
    },
  ) {
    if (!input.consentAccepted) {
      throw new BadRequestException('DPDP privacy consent is mandatory');
    }
    if (input.attendees.length !== input.quantity) {
      throw new BadRequestException('Attendee details count must match ticket quantity');
    }

    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const conference = await tx.conference.findUnique({
        where: { id: input.conferenceId },
        include: { organization: true },
      });
      if (!conference || conference.status !== ConferenceStatus.PUBLISHED) {
        throw new NotFoundException('Published conference not found');
      }
      if (now < conference.registrationOpensAt || now > conference.registrationClosesAt) {
        throw new BadRequestException('Registration window is currently closed for this conference');
      }

      // Enforce seat limits safely under concurrency using atomic conditional update
      const ticketCategory = await tx.ticketCategory.findUnique({
        where: { id: input.ticketCategoryId },
      });
      if (!ticketCategory || ticketCategory.conferenceId !== conference.id || !ticketCategory.isActive) {
        throw new NotFoundException('Ticket category not found for this conference');
      }

      const seatUpdate = await tx.ticketCategory.updateMany({
        where: {
          id: ticketCategory.id,
          seatsReserved: { lte: ticketCategory.seatLimit - input.quantity },
        },
        data: {
          seatsReserved: { increment: input.quantity },
        },
      });

      if (seatUpdate.count === 0) {
        throw new ConflictException(
          'Selected ticket category does not have enough seats remaining. Please join the waitlist.',
        );
      }

      // Determine applicable unit price (member -> early bird -> regular)
      let unitPriceInPaise = ticketCategory.priceInPaise;
      if (
        ticketCategory.earlyBirdPriceInPaise !== null &&
        ticketCategory.earlyBirdEndsAt &&
        now <= ticketCategory.earlyBirdEndsAt
      ) {
        unitPriceInPaise = ticketCategory.earlyBirdPriceInPaise;
      }
      if (input.isAssociationMember && ticketCategory.memberPriceInPaise !== null) {
        unitPriceInPaise = Math.min(unitPriceInPaise, ticketCategory.memberPriceInPaise);
      }
      if (ticketCategory.isComplimentary) {
        unitPriceInPaise = 0;
      }

      // Coupon validation
      let discountPercent: number | undefined;
      let discountFlatInPaise: number | undefined;
      let appliedCouponCode: string | undefined;

      if (input.couponCode && input.couponCode.trim().length > 0) {
        const code = input.couponCode.trim().toUpperCase();
        const coupon = await tx.coupon.findUnique({
          where: { conferenceId_code: { conferenceId: conference.id, code } },
        });
        if (
          !coupon ||
          !coupon.isActive ||
          now < coupon.validFrom ||
          now > coupon.validUntil ||
          coupon.usedCount >= coupon.maxUses
        ) {
          throw new BadRequestException('Coupon code is invalid or expired');
        }
        discountPercent = coupon.discountPercent ?? undefined;
        discountFlatInPaise = coupon.discountFlatInPaise ?? undefined;
        appliedCouponCode = code;

        await tx.coupon.update({
          where: { id: coupon.id },
          data: { usedCount: { increment: 1 } },
        });
      }

      const pricing = calculateRegistrationPricing({
        unitPriceInPaise,
        quantity: input.quantity,
        discountPercent,
        discountFlatInPaise,
        gstRatePercent: ticketCategory.gstRatePercent,
      });

      const regNumber = `MNX-REG-${new Date().getFullYear()}-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;

      const isFree = pricing.totalPayableInPaise === 0;

      const registration = await tx.registration.create({
        data: {
          registrationNumber: regNumber,
          organizationId: conference.organizationId,
          conferenceId: conference.id,
          ticketCategoryId: ticketCategory.id,
          userId: user.userId,
          status: isFree ? RegistrationStatus.CONFIRMED : RegistrationStatus.PENDING_PAYMENT,
          quantity: input.quantity,
          couponCode: appliedCouponCode,
          baseAmountInPaise: pricing.baseAmountInPaise,
          discountInPaise: pricing.discountInPaise,
          taxableAmountInPaise: pricing.taxableAmountInPaise,
          gstAmountInPaise: pricing.gstAmountInPaise,
          totalPayableInPaise: pricing.totalPayableInPaise,
          platformFeeInPaise: pricing.platformFeeInPaise,
          gatewayFeeInPaise: pricing.gatewayFeeInPaise,
          organizerNetShareInPaise: pricing.organizerNetShareInPaise,
          confirmedAt: isFree ? now : null,
          attendees: {
            create: input.attendees.map((a) => ({
              fullName: a.fullName,
              email: a.email.toLowerCase(),
              mobile: a.mobile,
              category: a.category,
              institution: a.institution,
              medicalRegistrationNo: a.medicalRegistrationNo,
              specialty: a.specialty,
            })),
          },
        },
        include: { attendees: true, conference: true, ticketCategory: true },
      });

      await tx.consentRecord.create({
        data: {
          userId: user.userId,
          purpose: `EVENT_REGISTRATION:${conference.id}`,
        },
      });

      let paymentOrder = null;
      let tickets: any[] = [];

      if (isFree) {
        // Complimentary registrations receive QR tickets immediately
        for (let i = 0; i < registration.attendees.length; i++) {
          const att = registration.attendees[i];
          const ticketNumber = `TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          const t = await tx.ticket.create({
            data: {
              ticketNumber,
              registrationId: registration.id,
              attendeeId: att.id,
              conferenceId: conference.id,
              qrToken: generateSignedQrToken(ticketNumber),
              status: TicketStatus.ACTIVE,
            },
          });
          tickets.push(t);
        }
      } else {
        paymentOrder = await tx.paymentOrder.create({
          data: {
            organizationId: conference.organizationId,
            registrationId: registration.id,
            provider: process.env.PAYMENT_MODE === 'razorpay' ? 'RAZORPAY' : 'MOCK_RAZORPAY',
            providerOrderId: `order_${crypto.randomBytes(8).toString('hex')}`,
            amountInPaise: pricing.totalPayableInPaise,
            status: PaymentOrderStatus.CREATED,
          },
        });
      }

      return { registration, paymentOrder, tickets };
    });

    if (result.registration.status === RegistrationStatus.CONFIRMED) {
      await this.notificationsService.sendNotification({
        userId: user.userId,
        recipient: user.email,
        channel: NotificationChannel.EMAIL,
        template: 'REGISTRATION_CONFIRMED',
        subject: `Registration Confirmed: ${result.registration.conference.title}`,
        body: `Your registration ${result.registration.registrationNumber} is confirmed.`,
      });
    }

    return result;
  }

  async joinWaitlist(
    user: AuthenticatedUser,
    input: { conferenceId: string; ticketCategoryId: string; fullName: string; email: string; mobile: string },
  ) {
    return this.prisma.waitlistEntry.create({
      data: {
        conferenceId: input.conferenceId,
        ticketCategoryId: input.ticketCategoryId,
        userId: user.userId,
        fullName: input.fullName,
        email: input.email,
        mobile: input.mobile,
      },
    });
  }

  async getMyRegistrations(userId: string) {
    return this.prisma.registration.findMany({
      where: { userId },
      include: {
        conference: {
          select: {
            id: true,
            title: true,
            slug: true,
            city: true,
            state: true,
            startsAt: true,
            endsAt: true,
            venueName: true,
            mode: true,
            cmeAuthorized: true,
            cancellationDeadlineHours: true,
            refundPolicyText: true,
          },
        },
        ticketCategory: { select: { id: true, name: true, attendeeCategory: true } },
        attendees: true,
        tickets: true,
        paymentOrders: { orderBy: { createdAt: 'desc' }, take: 1 },
        invoice: true,
        refundRequests: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getTicketQrDataUrl(user: AuthenticatedUser, ticketId: string) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { registration: { include: { conference: true } }, attendee: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    if (
      ticket.registration.userId !== user.userId &&
      user.primaryRole !== PlatformRole.SUPER_ADMIN
    ) {
      await this.organizationsService.assertOrgMembership(user, ticket.registration.organizationId);
    }

    const qrDataUrl = await QRCode.toDataURL(ticket.qrToken, { width: 260, margin: 2 });
    return {
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      qrToken: ticket.qrToken,
      qrDataUrl,
      status: ticket.status,
      attendeeName: ticket.attendee.fullName,
      conferenceTitle: ticket.registration.conference.title,
    };
  }

  async requestRefund(user: AuthenticatedUser, registrationId: string, reason: string) {
    const registration = await this.prisma.registration.findUnique({
      where: { id: registrationId },
      include: { conference: true },
    });
    if (!registration) throw new NotFoundException('Registration not found');
    if (registration.userId !== user.userId) {
      throw new ForbiddenException('You can only request a refund for your own registration');
    }
    if (registration.status !== RegistrationStatus.CONFIRMED) {
      throw new BadRequestException('Only confirmed registrations can request cancellation/refund');
    }

    const deadlineMs = registration.conference.cancellationDeadlineHours * 60 * 60 * 1000;
    const cutoff = new Date(registration.conference.startsAt.getTime() - deadlineMs);
    if (new Date() > cutoff) {
      throw new BadRequestException(
        `Cancellation deadline (${registration.conference.cancellationDeadlineHours}h before event) has passed`,
      );
    }

    const [refundRequest] = await this.prisma.$transaction([
      this.prisma.refundRequest.create({
        data: {
          registrationId: registration.id,
          requestedByUserId: user.userId,
          reason,
          requestedAmount: registration.totalPayableInPaise,
          status: RefundStatus.REQUESTED,
        },
      }),
      this.prisma.registration.update({
        where: { id: registration.id },
        data: {
          status: RegistrationStatus.REFUND_REQUESTED,
          cancellationReason: reason,
        },
      }),
    ]);

    await this.auditService.log({
      actorUserId: user.userId,
      organizationId: registration.organizationId,
      entityType: 'RefundRequest',
      entityId: refundRequest.id,
      action: 'REFUND_REQUESTED',
      details: { registrationId, reason },
    });

    return refundRequest;
  }

  async listConferenceRegistrations(user: AuthenticatedUser, conferenceId: string) {
    const conf = await this.prisma.conference.findUnique({ where: { id: conferenceId } });
    if (!conf) throw new NotFoundException('Conference not found');
    await this.organizationsService.assertOrgMembership(user, conf.organizationId);

    return this.prisma.registration.findMany({
      where: { conferenceId },
      include: {
        ticketCategory: { select: { name: true, attendeeCategory: true } },
        attendees: true,
        tickets: true,
        paymentOrders: { orderBy: { createdAt: 'desc' }, take: 1 },
        refundRequests: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async exportConferenceRegistrationsCsv(user: AuthenticatedUser, conferenceId: string): Promise<string> {
    const rows = await this.listConferenceRegistrations(user, conferenceId);
    const header = [
      'RegistrationNo',
      'Status',
      'Category',
      'Quantity',
      'TotalINR',
      'AttendeeNames',
      'AttendeeEmails',
      'CreatedAt',
    ].join(',');

    const lines = rows.map((r) =>
      [
        r.registrationNumber,
        r.status,
        `"${r.ticketCategory.name.replace(/"/g, '""')}"`,
        r.quantity,
        (r.totalPayableInPaise / 100).toFixed(2),
        `"${r.attendees.map((a) => a.fullName).join('; ').replace(/"/g, '""')}"`,
        `"${r.attendees.map((a) => a.email).join('; ')}"`,
        r.createdAt.toISOString(),
      ].join(','),
    );
    return [header, ...lines].join('\n');
  }
}
