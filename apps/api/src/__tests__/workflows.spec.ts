import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import {
  CheckinResult,
  ConferenceStatus,
  OrganizationVerificationStatus,
  PaymentOrderStatus,
  PlatformRole,
  RegistrationStatus,
  TicketStatus,
} from '@prisma/client';
import { CheckinService } from '../checkin/checkin.module';
import { ConferencesService } from '../conferences/conferences.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { PaymentsService } from '../payments/payments.service';
import { RegistrationsService } from '../registrations/registrations.service';

const organizerUser = {
  userId: 'user-org-1',
  email: 'org@mednexa.in',
  fullName: 'Dr. Kavita',
  primaryRole: PlatformRole.ORGANIZER_ADMIN,
  organizationIds: ['org-1'],
};

const doctorUser = {
  userId: 'user-doc-1',
  email: 'doc@mednexa.in',
  fullName: 'Dr. Ananya',
  primaryRole: PlatformRole.DOCTOR,
  organizationIds: [],
};

describe('MedNexa Critical Business Workflows (QA Scenarios)', () => {
  it('Workflow A: blocks unverified organizer from submitting or publishing an event', async () => {
    const prismaMock: any = {
      conference: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'conf-1',
          organizationId: 'org-1',
          status: ConferenceStatus.DRAFT,
          organization: { verificationStatus: OrganizationVerificationStatus.UNDER_REVIEW },
          ticketCategories: [{ id: 'tc-1' }],
        }),
      },
      organizationMember: {
        findUnique: jest.fn().mockResolvedValue({ isActive: true }),
      },
    };
    const auditMock: any = { log: jest.fn() };
    const orgService = new OrganizationsService(prismaMock, auditMock);
    const confService = new ConferencesService(prismaMock, orgService, auditMock);

    await expect(confService.submitForApproval(organizerUser, 'conf-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('QA Scenario 1: rejects registration when final seat is claimed concurrently', async () => {
    const txMock: any = {
      conference: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'conf-1',
          organizationId: 'org-1',
          status: ConferenceStatus.PUBLISHED,
          registrationOpensAt: new Date(Date.now() - 10000),
          registrationClosesAt: new Date(Date.now() + 100000),
        }),
      },
      ticketCategory: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tc-1',
          conferenceId: 'conf-1',
          isActive: true,
          seatLimit: 100,
          seatsReserved: 100,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    const prismaMock: any = {
      $transaction: jest.fn((cb: any) => cb(txMock)),
    };
    const regService = new RegistrationsService(
      prismaMock,
      { log: jest.fn() } as any,
      { sendNotification: jest.fn() } as any,
      { assertOrgMembership: jest.fn() } as any,
    );

    await expect(
      regService.createRegistration(doctorUser, {
        conferenceId: 'conf-1',
        ticketCategoryId: 'tc-1',
        quantity: 1,
        consentAccepted: true,
        attendees: [
          {
            fullName: 'Dr. Ananya',
            email: 'doc@mednexa.in',
            mobile: '9800000003',
            category: 'DOCTOR' as any,
          },
        ],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('Workflow B & QA Scenario 3: ignores duplicate payment webhook events idempotently', async () => {
    const prismaMock: any = {
      webhookEvent: {
        findUnique: jest.fn().mockResolvedValue({ id: 'wh-1', eventId: 'evt_123' }),
      },
    };

    const paymentsService = new PaymentsService(
      prismaMock,
      { log: jest.fn() } as any,
      { sendNotification: jest.fn() } as any,
      { assertOrgMembership: jest.fn() } as any,
    );

    const res = await paymentsService.processWebhook({
      provider: 'MOCK_RAZORPAY',
      eventId: 'evt_123',
      eventType: 'payment.captured',
      providerOrderId: 'order_1',
    });

    expect(res).toEqual({
      duplicate: true,
      status: 'ALREADY_PROCESSED',
      eventId: 'evt_123',
    });
  });

  it('Workflow B: pending payment never confirms registration or issues tickets', async () => {
    const txMock: any = {
      webhookEvent: { create: jest.fn() },
      paymentOrder: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'po-1',
          providerOrderId: 'order_1',
          status: PaymentOrderStatus.CREATED,
          registration: { attendees: [], conference: { organization: {} }, user: {} },
        }),
        update: jest.fn().mockResolvedValue({ id: 'po-1', status: PaymentOrderStatus.PENDING }),
      },
      registration: { update: jest.fn() },
      ticket: { create: jest.fn() },
    };

    const prismaMock: any = {
      webhookEvent: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((cb: any) => cb(txMock)),
    };

    const paymentsService = new PaymentsService(
      prismaMock,
      { log: jest.fn() } as any,
      { sendNotification: jest.fn() } as any,
      { assertOrgMembership: jest.fn() } as any,
    );

    const res = await paymentsService.processWebhook({
      provider: 'MOCK_RAZORPAY',
      eventId: 'evt_pending_1',
      eventType: 'payment.pending',
      providerOrderId: 'order_1',
    });

    expect(res.status).toBe('PENDING');
    expect(txMock.registration.update).not.toHaveBeenCalled();
    expect(txMock.ticket.create).not.toHaveBeenCalled();
  });

  it('Workflow E & QA Scenario 4/8: rejects cancelled tickets and flags duplicate QR scans', async () => {
    const staffUser = { ...organizerUser, primaryRole: PlatformRole.CHECKIN_STAFF };
    const prismaMock: any = {
      conference: { findUnique: jest.fn().mockResolvedValue({ id: 'conf-1', organizationId: 'org-1' }) },
      organizationMember: { findUnique: jest.fn().mockResolvedValue(null) },
      checkinStaffAssignment: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
      ticket: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'tkt-cancelled',
            conferenceId: 'conf-1',
            status: TicketStatus.REVOKED,
            attendee: { fullName: 'Dr. Cancelled' },
            registration: { status: RegistrationStatus.REFUNDED, ticketCategory: { name: 'Doctor' } },
            checkinRecords: [],
          })
          .mockResolvedValueOnce({
            id: 'tkt-dup',
            ticketNumber: 'TKT-001',
            conferenceId: 'conf-1',
            status: TicketStatus.CHECKED_IN,
            attendee: { fullName: 'Dr. Already Checked In' },
            registration: { status: RegistrationStatus.CONFIRMED, ticketCategory: { name: 'Doctor' } },
            checkinRecords: [{ counterName: 'Counter 1', scannedAt: new Date('2027-02-12T09:05:00Z') }],
          }),
      },
      checkinRecord: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((cb: any) =>
        cb({
          ticket: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
          checkinRecord: { create: jest.fn().mockResolvedValue({}) },
        }),
      ),
    };

    const checkinService = new CheckinService(prismaMock, { log: jest.fn() } as any);

    const cancelledRes = await checkinService.scanTicket(staffUser, {
      conferenceId: 'conf-1',
      qrOrTicket: 'TKT-REVOKED',
    });
    expect(cancelledRes.valid).toBe(false);
    expect(cancelledRes.result).toBe(CheckinResult.CANCELLED_OR_REFUNDED);

    const dupRes = await checkinService.scanTicket(staffUser, {
      conferenceId: 'conf-1',
      qrOrTicket: 'TKT-001',
    });
    expect(dupRes.valid).toBe(false);
    expect(dupRes.result).toBe(CheckinResult.DUPLICATE_SCAN);
  });

  it('QA Scenario 5: enforces tenant isolation across organizations', async () => {
    const prismaMock: any = {
      organizationMember: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const orgService = new OrganizationsService(prismaMock, { log: jest.fn() } as any);

    await expect(orgService.assertOrgMembership(organizerUser, 'org-other')).rejects.toThrow(
      ForbiddenException,
    );
  });
});
