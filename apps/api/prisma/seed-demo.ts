import { loadWorkspaceEnv } from '../src/common/load-env';

loadWorkspaceEnv();

import {
  AttendeeCategory,
  CheckinResult,
  OrganizationType,
  OrganizationVerificationStatus,
  PaymentOrderStatus,
  PlatformRole,
  PrismaClient,
  RefundStatus,
  RegistrationStatus,
  TicketStatus,
  TransactionType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';

const prisma = new PrismaClient();

function signQrToken(ticketNumber: string): string {
  const secret =
    process.env.QR_SIGNING_SECRET || 'mednexa-dev-qr-hmac-secret-change-in-production';
  const payload = `${ticketNumber}.${crypto.randomBytes(6).toString('hex')}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 16);
  return `MNX-${payload}-${sig}`;
}

async function main() {
  const passwordHash = await bcrypt.hash('MedNexa@2026', 10);

  const superAdmin = await prisma.user.findUniqueOrThrow({
    where: { email: 'admin@mednexa.in' },
  });
  const staff = await prisma.user.findUniqueOrThrow({
    where: { email: 'desk@cardiosoc.in' },
  });
  const drAnanya = await prisma.user.findUniqueOrThrow({
    where: { email: 'dr.ananya@mednexa.in' },
  });
  const verifiedOrg = await prisma.organization.findUniqueOrThrow({
    where: { slug: 'indian-society-clinical-cardiology' },
  });

  // 1. Additional synthetic organization (Verified) for multi-society Admin view
  await prisma.organization.upsert({
    where: { slug: 'national-oncology-research-society' },
    update: {},
    create: {
      name: 'National Oncology & Research Society',
      slug: 'national-oncology-research-society',
      type: OrganizationType.MEDICAL_COLLEGE,
      verificationStatus: OrganizationVerificationStatus.VERIFIED,
      verifiedAt: new Date(),
      verifiedByUserId: superAdmin.id,
      verificationNotes: 'Society registration and PAN verified.',
      addressLine1: '101 Marine Drive Medical Tower',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400002',
      authorizedRepName: 'Dr. Siddharth Kulkarni',
      authorizedRepDesignation: 'Joint Secretary',
      authorizedRepEmail: 'oncology.demo@example.org',
      authorizedRepMobile: '9800000021',
      gstin: '27AAACN9988K1Z4',
      pan: 'AAACN9988K',
      subscriptionPlan: 'PRO',
    },
  });

  // 2. Additional synthetic doctors/residents (zero real PII)
  const demoDoctors = [
    {
      email: 'dr.rohan.demo@example.org',
      mobile: '9800000101',
      fullName: 'Dr. Rohan Deshpande',
      specialty: 'Neurology',
      institution: 'Manipal Hospital, Bengaluru',
      regNo: 'KMC-2018-55102',
      council: 'Karnataka Medical Council',
      city: 'Bengaluru',
      state: 'Karnataka',
    },
    {
      email: 'dr.priya.demo@example.org',
      mobile: '9800000102',
      fullName: 'Dr. Priya Nair',
      specialty: 'Oncology',
      institution: 'Tata Memorial Hospital, Mumbai',
      regNo: 'MMC-2016-30941',
      council: 'Maharashtra Medical Council',
      city: 'Mumbai',
      state: 'Maharashtra',
    },
    {
      email: 'dr.arjun.demo@example.org',
      mobile: '9800000103',
      fullName: 'Dr. Arjun Verma',
      specialty: 'Orthopedics',
      institution: 'Deenanath Mangeshkar Hospital, Pune',
      regNo: 'MMC-2020-81124',
      council: 'Maharashtra Medical Council',
      city: 'Pune',
      state: 'Maharashtra',
    },
    {
      email: 'dr.sneha.demo@example.org',
      mobile: '9800000104',
      fullName: 'Dr. Sneha Patil',
      specialty: 'Internal Medicine',
      institution: 'GMC Nagpur',
      regNo: 'MMC-2022-44219',
      council: 'Maharashtra Medical Council',
      city: 'Nagpur',
      state: 'Maharashtra',
    },
    {
      email: 'dr.kabir.demo@example.org',
      mobile: '9800000105',
      fullName: 'Dr. Kabir Sharma',
      specialty: 'Cardiology',
      institution: 'Apollo Hospitals, Hyderabad',
      regNo: 'TSMC-2017-61209',
      council: 'Telangana State Medical Council',
      city: 'Hyderabad',
      state: 'Telangana',
    },
    {
      email: 'dr.meera.demo@example.org',
      mobile: '9800000106',
      fullName: 'Dr. Meera Joshi',
      specialty: 'Dermatology',
      institution: 'SMS Medical College, Jaipur',
      regNo: 'RMC-2021-19832',
      council: 'Rajasthan Medical Council',
      city: 'Jaipur',
      state: 'Rajasthan',
    },
  ];

  const users = new Map<string, typeof drAnanya>();
  users.set(drAnanya.email, drAnanya);

  for (const d of demoDoctors) {
    const user = await prisma.user.upsert({
      where: { email: d.email },
      update: {},
      create: {
        email: d.email,
        mobile: d.mobile,
        fullName: d.fullName,
        passwordHash,
        primaryRole: PlatformRole.DOCTOR,
        emailVerified: true,
        mobileVerified: true,
        profile: {
          create: {
            designation: 'Consultant Physician',
            institution: d.institution,
            specialty: d.specialty,
            medicalRegistrationNo: d.regNo,
            medicalCouncilName: d.council,
            credentialsVerified: true,
            credentialsVerifiedAt: new Date(),
            city: d.city,
            state: d.state,
          },
        },
      },
    });
    users.set(d.email, user);
  }

  // 3. Load published conferences with ticket categories
  const confList = await prisma.conference.findMany({
    where: {
      slug: {
        in: [
          'cardiology-conference-hyderabad-2027',
          'precision-oncology-conclave-mumbai-2027',
          'neurology-stroke-summit-bengaluru-2027',
          'orthopedic-arthroscopy-masterclass-pune-2027',
          'physicon-internal-medicine-congress-nagpur-2027',
          'clinical-dermatology-aesthetics-forum-jaipur-2027',
        ],
      },
    },
    include: { ticketCategories: true },
  });
  const confBySlug = new Map(confList.map((c) => [c.slug, c]));

  const regDefs: Array<{
    regNo: string;
    ticketNo: string;
    invoiceNo: string;
    slug: string;
    email: string;
    status: RegistrationStatus;
    checkedIn?: boolean;
    refundReason?: string;
    categoryIdx?: number;
  }> = [
    { regNo: 'MNX-REG-2027-0002', ticketNo: 'TKT-HYD27-0002', invoiceNo: 'INV-MNX-2027-0002', slug: 'cardiology-conference-hyderabad-2027', email: 'dr.kabir.demo@example.org', status: RegistrationStatus.CONFIRMED, checkedIn: true },
    { regNo: 'MNX-REG-2027-0003', ticketNo: 'TKT-ONC27-0001', invoiceNo: 'INV-MNX-2027-0003', slug: 'precision-oncology-conclave-mumbai-2027', email: 'dr.priya.demo@example.org', status: RegistrationStatus.CONFIRMED, checkedIn: true },
    { regNo: 'MNX-REG-2027-0004', ticketNo: 'TKT-ONC27-0002', invoiceNo: 'INV-MNX-2027-0004', slug: 'precision-oncology-conclave-mumbai-2027', email: 'dr.ananya@mednexa.in', status: RegistrationStatus.CONFIRMED, checkedIn: false },
    { regNo: 'MNX-REG-2027-0005', ticketNo: 'TKT-NEU27-0001', invoiceNo: 'INV-MNX-2027-0005', slug: 'neurology-stroke-summit-bengaluru-2027', email: 'dr.rohan.demo@example.org', status: RegistrationStatus.CONFIRMED, checkedIn: true },
    { regNo: 'MNX-REG-2027-0006', ticketNo: 'TKT-NEU27-0002', invoiceNo: 'INV-MNX-2027-0006', slug: 'neurology-stroke-summit-bengaluru-2027', email: 'dr.ananya@mednexa.in', status: RegistrationStatus.PENDING_PAYMENT },
    { regNo: 'MNX-REG-2027-0007', ticketNo: 'TKT-ORT27-0001', invoiceNo: 'INV-MNX-2027-0007', slug: 'orthopedic-arthroscopy-masterclass-pune-2027', email: 'dr.arjun.demo@example.org', status: RegistrationStatus.CONFIRMED, refundReason: 'Clinical emergency duty roster change.' },
    { regNo: 'MNX-REG-2027-0008', ticketNo: 'TKT-PHY27-0001', invoiceNo: 'INV-MNX-2027-0008', slug: 'physicon-internal-medicine-congress-nagpur-2027', email: 'dr.sneha.demo@example.org', status: RegistrationStatus.CONFIRMED, checkedIn: true },
    { regNo: 'MNX-REG-2027-0009', ticketNo: 'TKT-PHY27-0002', invoiceNo: 'INV-MNX-2027-0009', slug: 'physicon-internal-medicine-congress-nagpur-2027', email: 'dr.kabir.demo@example.org', status: RegistrationStatus.CONFIRMED },
    { regNo: 'MNX-REG-2027-0010', ticketNo: 'TKT-DRM27-0001', invoiceNo: 'INV-MNX-2027-0010', slug: 'clinical-dermatology-aesthetics-forum-jaipur-2027', email: 'dr.meera.demo@example.org', status: RegistrationStatus.CONFIRMED },
    { regNo: 'MNX-REG-2027-0011', ticketNo: 'TKT-HYD27-0003', invoiceNo: 'INV-MNX-2027-0011', slug: 'cardiology-conference-hyderabad-2027', email: 'dr.rohan.demo@example.org', status: RegistrationStatus.CONFIRMED, refundReason: 'Travel conflict — requested early cancellation refund.' },
    { regNo: 'MNX-REG-2027-0012', ticketNo: 'TKT-PHY27-0003', invoiceNo: 'INV-MNX-2027-0012', slug: 'physicon-internal-medicine-congress-nagpur-2027', email: 'dr.ananya@mednexa.in', status: RegistrationStatus.CONFIRMED, checkedIn: true },
  ];

  let insertedRegs = 0;

  for (const def of regDefs) {
    const exists = await prisma.registration.findUnique({
      where: { registrationNumber: def.regNo },
      include: { tickets: true },
    });
    if (exists && (def.status !== RegistrationStatus.CONFIRMED || exists.tickets.length > 0)) {
      continue;
    }
    if (exists) {
      const orders = await prisma.paymentOrder.findMany({ where: { registrationId: exists.id }, select: { id: true } });
      if (orders.length > 0) {
        await prisma.transaction.deleteMany({ where: { paymentOrderId: { in: orders.map((o) => o.id) } } });
      }
      await prisma.paymentOrder.deleteMany({ where: { registrationId: exists.id } });
      await prisma.registration.delete({ where: { id: exists.id } });
    }

    const conf = confBySlug.get(def.slug);
    const user = users.get(def.email);
    if (!conf || !user || conf.ticketCategories.length === 0) continue;

    const cat = conf.ticketCategories[def.categoryIdx ?? 0];
    const base = cat.earlyBirdPriceInPaise ?? cat.priceInPaise;
    const gst = Math.round(base * (cat.gstRatePercent / 100));
    const total = base + gst;
    const platformFee = Math.round(base * 0.03);
    const gatewayFee = Math.round(total * 0.02);
    const netShare = Math.max(0, base - platformFee - gatewayFee);
    const isConfirmed = def.status === RegistrationStatus.CONFIRMED;

    const reg = await prisma.registration.create({
      data: {
        registrationNumber: def.regNo,
        organizationId: verifiedOrg.id,
        conferenceId: conf.id,
        ticketCategoryId: cat.id,
        userId: user.id,
        status: def.status,
        quantity: 1,
        baseAmountInPaise: base,
        discountInPaise: 0,
        taxableAmountInPaise: base,
        gstAmountInPaise: gst,
        totalPayableInPaise: total,
        platformFeeInPaise: platformFee,
        gatewayFeeInPaise: gatewayFee,
        organizerNetShareInPaise: netShare,
        confirmedAt: isConfirmed ? new Date() : null,
        attendees: {
          create: {
            fullName: user.fullName,
            email: user.email,
            mobile: user.mobile,
            category: AttendeeCategory.DOCTOR,
            specialty: conf.specialty,
          },
        },
      },
      include: { attendees: true },
    });

    await prisma.ticketCategory.update({
      where: { id: cat.id },
      data: { seatsReserved: { increment: 1 } },
    });

    const payOrderId = `order_demo_${def.regNo.slice(-4)}`;
    const payId = `pay_demo_${def.regNo.slice(-4)}`;

    await prisma.paymentOrder.create({
      data: {
        organizationId: verifiedOrg.id,
        registrationId: reg.id,
        provider: 'MOCK_RAZORPAY',
        providerOrderId: payOrderId,
        providerPaymentId: isConfirmed ? payId : null,
        amountInPaise: total,
        status: isConfirmed ? PaymentOrderStatus.PAID : PaymentOrderStatus.CREATED,
        paidAt: isConfirmed ? new Date() : null,
        ...(isConfirmed
          ? {
              transactions: {
                create: {
                  type: TransactionType.PAYMENT,
                  amountInPaise: total,
                  providerRef: payId,
                },
              },
            }
          : {}),
      },
    });

    if (isConfirmed) {
      const qrToken = signQrToken(def.ticketNo);
      const ticket = await prisma.ticket.create({
        data: {
          ticketNumber: def.ticketNo,
          registrationId: reg.id,
          attendeeId: reg.attendees[0].id,
          conferenceId: conf.id,
          qrToken,
          status: def.checkedIn ? TicketStatus.CHECKED_IN : TicketStatus.ACTIVE,
        },
      });

      await prisma.invoice.create({
        data: {
          invoiceNumber: def.invoiceNo,
          organizationId: verifiedOrg.id,
          registrationId: reg.id,
          buyerName: user.fullName,
          buyerEmail: user.email,
          sellerName: verifiedOrg.name,
          sellerGstin: verifiedOrg.gstin,
          taxableAmountInPaise: base,
          gstAmountInPaise: gst,
          totalAmountInPaise: total,
        },
      });

      if (def.checkedIn) {
        await prisma.checkinRecord.create({
          data: {
            conferenceId: conf.id,
            ticketId: ticket.id,
            scannedToken: qrToken,
            scannedByUserId: staff.id,
            counterName: 'Desk A — Main Registration',
            result: CheckinResult.SUCCESS,
            notes: 'Demo QR check-in verified',
          },
        });
      }

      if (def.refundReason) {
        await prisma.refundRequest.create({
          data: {
            registrationId: reg.id,
            requestedByUserId: user.id,
            reason: def.refundReason,
            requestedAmount: Math.round(total * 0.8),
            status: RefundStatus.REQUESTED,
          },
        });
      }
    }

    insertedRegs++;
  }

  // 4. Populate Audit Logs if few exist (for Super Admin Governance console)
  const auditCount = await prisma.auditLog.count();
  if (auditCount < 6) {
    await prisma.auditLog.createMany({
      data: [
        {
          actorUserId: superAdmin.id,
          organizationId: verifiedOrg.id,
          entityType: 'Organization',
          entityId: verifiedOrg.id,
          action: 'ORGANIZATION_VERIFIED',
          details: { notes: 'PAN, GSTIN & registration certificate approved' },
        },
        {
          actorUserId: superAdmin.id,
          organizationId: verifiedOrg.id,
          entityType: 'Conference',
          entityId: verifiedOrg.id,
          action: 'CONFERENCE_APPROVED',
          details: { title: 'National Stroke & Neurocritical Care Summit 2027' },
        },
        {
          actorUserId: superAdmin.id,
          organizationId: verifiedOrg.id,
          entityType: 'Conference',
          entityId: verifiedOrg.id,
          action: 'CONFERENCE_PUBLISHED',
          details: { title: 'PHYSICON Internal Medicine Annual Congress 2027' },
        },
        {
          actorUserId: staff.id,
          organizationId: verifiedOrg.id,
          entityType: 'Ticket',
          entityId: staff.id,
          action: 'CHECKIN_SUCCESS',
          details: { counter: 'Desk A — Main Registration' },
        },
        {
          actorUserId: drAnanya.id,
          organizationId: verifiedOrg.id,
          entityType: 'Registration',
          entityId: drAnanya.id,
          action: 'REGISTRATION_CONFIRMED',
          details: { conference: 'PHYSICON Internal Medicine Annual Congress 2027' },
        },
        {
          actorUserId: superAdmin.id,
          organizationId: verifiedOrg.id,
          entityType: 'Organization',
          entityId: superAdmin.id,
          action: 'SOCIETY_REVIEW_QUEUED',
          details: { organization: 'Deccan Neuro Academic Trust' },
        },
      ],
    });
  }

  console.log(`Demo seed finished. Added ${insertedRegs} new registrations (with tickets, GST invoices, check-ins, refunds & audit logs).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
