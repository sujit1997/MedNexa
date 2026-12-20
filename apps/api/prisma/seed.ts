import { loadWorkspaceEnv } from '../src/common/load-env';

loadWorkspaceEnv();

import {
  AttendeeCategory,
  ConferenceCategory,
  ConferenceMode,
  ConferenceStatus,
  OrganizationType,
  OrganizationVerificationStatus,
  PaymentOrderStatus,
  PlatformRole,
  PrismaClient,
  RegistrationStatus,
  TicketStatus,
  TransactionType,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'node:crypto';

const prisma = new PrismaClient();

function signQrToken(ticketNumber: string): string {
  const secret = process.env.QR_SIGNING_SECRET || 'mednexa-dev-qr-hmac-secret-change-in-production';
  const payload = `${ticketNumber}.${crypto.randomBytes(6).toString('hex')}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 16);
  return `MNX-${payload}-${sig}`;
}

async function main() {
  const passwordHash = await bcrypt.hash('MedNexa@2026', 10);

  // 1. Core Users across roles
  const superAdmin = await prisma.user.upsert({
    where: { email: 'admin@mednexa.in' },
    update: {},
    create: {
      email: 'admin@mednexa.in',
      mobile: '9800000001',
      fullName: 'Aarav Mehta (Super Admin)',
      passwordHash,
      primaryRole: PlatformRole.SUPER_ADMIN,
      emailVerified: true,
      mobileVerified: true,
    },
  });

  const organizerUser = await prisma.user.upsert({
    where: { email: 'organizer@cardiosoc.in' },
    update: {},
    create: {
      email: 'organizer@cardiosoc.in',
      mobile: '9800000002',
      fullName: 'Dr. Kavita Rao',
      passwordHash,
      primaryRole: PlatformRole.ORGANIZER_ADMIN,
      emailVerified: true,
      mobileVerified: true,
      profile: {
        create: {
          designation: 'Honorary Secretary',
          institution: 'Indian Society of Clinical Cardiology',
          specialty: 'Cardiology',
          medicalRegistrationNo: 'TSMC-48219',
          medicalCouncilName: 'Telangana State Medical Council',
          credentialsVerified: true,
          credentialsVerifiedAt: new Date(),
          city: 'Hyderabad',
          state: 'Telangana',
        },
      },
    },
  });

  const pendingOrgUser = await prisma.user.upsert({
    where: { email: 'dean@aiims-academy.in' },
    update: {},
    create: {
      email: 'dean@aiims-academy.in',
      mobile: '9800000005',
      fullName: 'Dr. Vikram Sethi',
      passwordHash,
      primaryRole: PlatformRole.ORGANIZER_ADMIN,
      emailVerified: true,
      mobileVerified: true,
    },
  });

  const doctorUser = await prisma.user.upsert({
    where: { email: 'dr.ananya@mednexa.in' },
    update: {},
    create: {
      email: 'dr.ananya@mednexa.in',
      mobile: '9800000003',
      fullName: 'Dr. Ananya Deshmukh',
      passwordHash,
      primaryRole: PlatformRole.DOCTOR,
      emailVerified: true,
      mobileVerified: true,
      profile: {
        create: {
          designation: 'Senior Resident - Cardiology',
          institution: 'KEM Hospital, Mumbai',
          specialty: 'Cardiology',
          medicalRegistrationNo: 'MMC-2019-77312',
          medicalCouncilName: 'Maharashtra Medical Council',
          credentialsVerified: true,
          credentialsVerifiedAt: new Date(),
          city: 'Mumbai',
          state: 'Maharashtra',
        },
      },
    },
  });

  const checkinStaffUser = await prisma.user.upsert({
    where: { email: 'desk@cardiosoc.in' },
    update: {},
    create: {
      email: 'desk@cardiosoc.in',
      mobile: '9800000004',
      fullName: 'Rohan Nair (Check-in Staff)',
      passwordHash,
      primaryRole: PlatformRole.CHECKIN_STAFF,
      emailVerified: true,
      mobileVerified: true,
    },
  });

  // 2. Organizations (1 Verified, 1 Under Review for Super Admin queue)
  const verifiedOrg = await prisma.organization.upsert({
    where: { slug: 'indian-society-clinical-cardiology' },
    update: {},
    create: {
      name: 'Indian Society of Clinical Cardiology',
      slug: 'indian-society-clinical-cardiology',
      type: OrganizationType.ASSOCIATION,
      verificationStatus: OrganizationVerificationStatus.VERIFIED,
      verifiedAt: new Date(),
      verifiedByUserId: superAdmin.id,
      verificationNotes: 'Registration certificate, PAN, and GSTIN verified.',
      addressLine1: '42 Jubilee Hills Medical Chambers',
      city: 'Hyderabad',
      state: 'Telangana',
      pincode: '500033',
      authorizedRepName: 'Dr. Kavita Rao',
      authorizedRepDesignation: 'Honorary Secretary',
      authorizedRepEmail: 'organizer@cardiosoc.in',
      authorizedRepMobile: '9800000002',
      gstin: '36AAACI1234A1Z5',
      pan: 'AAACI1234A',
      bankAccountName: 'Indian Society of Clinical Cardiology',
      bankAccountNumberLast4: '4821',
      bankIfsc: 'HDFC0001234',
      subscriptionPlan: 'SCIENTIFIC',
      members: {
        create: [
          { userId: organizerUser.id, role: PlatformRole.ORGANIZER_ADMIN },
          { userId: checkinStaffUser.id, role: PlatformRole.CHECKIN_STAFF },
        ],
      },
    },
  });

  await prisma.organization.upsert({
    where: { slug: 'deccan-neuro-academic-trust' },
    update: {},
    create: {
      name: 'Deccan Neuro Academic Trust',
      slug: 'deccan-neuro-academic-trust',
      type: OrganizationType.HOSPITAL,
      verificationStatus: OrganizationVerificationStatus.UNDER_REVIEW,
      addressLine1: '18 Residency Road, Sadashivanagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560080',
      authorizedRepName: 'Dr. Vikram Sethi',
      authorizedRepDesignation: 'Academic Director',
      authorizedRepEmail: 'dean@aiims-academy.in',
      authorizedRepMobile: '9800000005',
      gstin: '29AABCD5678E1Z2',
      pan: 'AABCD5678E',
      members: {
        create: [{ userId: pendingOrgUser.id, role: PlatformRole.ORGANIZER_ADMIN }],
      },
    },
  });

  // 3. Conferences (2 Published + 1 Submitted waiting for Super Admin approval)
  const existingCardio = await prisma.conference.findUnique({
    where: { slug: 'cardiology-conference-hyderabad-2027' },
  });

  if (!existingCardio) {
    const cardioConf = await prisma.conference.create({
      data: {
        organizationId: verifiedOrg.id,
        title: 'Annual Indian Cardiology & Interventional Summit 2027',
        slug: 'cardiology-conference-hyderabad-2027',
        shortDescription:
          '3-day national CME & scientific congress on structural heart disease, coronary interventions, and preventive cardiology.',
        description:
          'Join 1,500+ cardiologists, cardiac surgeons, residents, and researchers at HICC Hyderabad for live cath-lab transmissions, hands-on echo workshops, and peer-reviewed scientific sessions.',
        specialty: 'Cardiology',
        category: ConferenceCategory.NATIONAL,
        mode: ConferenceMode.HYBRID,
        status: ConferenceStatus.PUBLISHED,
        approvedAt: new Date(),
        publishedAt: new Date(),
        city: 'Hyderabad',
        state: 'Telangana',
        venueName: 'Hyderabad International Convention Centre (HICC)',
        venueAddress: 'Novotel & HICC Complex, Madhapur, Hyderabad 500081',
        timezone: 'Asia/Kolkata',
        startsAt: new Date('2027-02-12T09:00:00+05:30'),
        endsAt: new Date('2027-02-14T18:00:00+05:30'),
        registrationOpensAt: new Date('2026-10-01T00:00:00+05:30'),
        registrationClosesAt: new Date('2027-02-10T23:59:00+05:30'),
        refundPolicyText:
          '80% refund on cancellations requested at least 72 hours prior to conference start. No refunds after registration closes.',
        cancellationDeadlineHours: 72,
        cmeAuthorized: true,
        cmeAccreditationNote: '12 CME Credit Hours applied with Telangana State Medical Council (Ref: TSMC/CME/2027/104)',
        seoTitle: 'Cardiology Conference Hyderabad 2027 | MedNexa Events',
        seoDescription:
          'Register for Annual Indian Cardiology & Interventional Summit 2027 in Hyderabad. View agenda, speakers, and tickets.',
        isFeatured: true,
        speakers: {
          create: [
            {
              fullName: 'Dr. Rameshwar Kulkarni',
              designation: 'Chief of Interventional Cardiology',
              institution: 'Asian Heart Institute, Mumbai',
              specialty: 'Interventional Cardiology',
              bio: 'Pioneer in complex bifurcation PCI and transcatheter valve therapies with 200+ peer-reviewed publications.',
              displayOrder: 1,
            },
            {
              fullName: 'Dr. Meenakshi Iyer',
              designation: 'Professor & Head of Cardiology',
              institution: 'CMC Vellore',
              specialty: 'Heart Failure & Electrophysiology',
              bio: 'National investigator for multi-center heart failure registries in India.',
              displayOrder: 2,
            },
          ],
        },
        agendaItems: {
          create: [
            {
              dayNumber: 1,
              title: 'Inaugural Keynote: Future of Structural Heart Interventions in India',
              trackName: 'Main Plenary',
              hallName: 'Hall A — Charminar',
              speakerNames: 'Dr. Rameshwar Kulkarni',
              startsAt: new Date('2027-02-12T09:30:00+05:30'),
              endsAt: new Date('2027-02-12T11:00:00+05:30'),
            },
            {
              dayNumber: 1,
              title: 'Hands-on 3D Echocardiography & Valve Sizing Workshop',
              trackName: 'Workshops',
              hallName: 'Workshop Lab 2',
              speakerNames: 'Dr. Meenakshi Iyer',
              startsAt: new Date('2027-02-12T14:00:00+05:30'),
              endsAt: new Date('2027-02-12T17:00:00+05:30'),
            },
            {
              dayNumber: 2,
              title: 'Live Cath-Lab Transmission & Complex Bifurcation Case Discussions',
              trackName: 'Interventional Track',
              hallName: 'Hall A — Charminar',
              speakerNames: 'Dr. Rameshwar Kulkarni, Dr. Kavita Rao',
              startsAt: new Date('2027-02-13T10:00:00+05:30'),
              endsAt: new Date('2027-02-13T13:00:00+05:30'),
            },
          ],
        },
        ticketCategories: {
          create: [
            {
              name: 'Practicing Doctor (Delegate)',
              attendeeCategory: AttendeeCategory.DOCTOR,
              description: 'Full 3-day scientific access, lunch, and conference kit',
              priceInPaise: 650000,
              earlyBirdPriceInPaise: 499900,
              earlyBirdEndsAt: new Date('2027-01-15T23:59:59+05:30'),
              memberPriceInPaise: 449900,
              gstRatePercent: 18,
              seatLimit: 500,
              seatsReserved: 1,
            },
            {
              name: 'PG Resident / Medical Student',
              attendeeCategory: AttendeeCategory.RESIDENT,
              description: 'Valid institutional ID required at check-in desk',
              priceInPaise: 250000,
              earlyBirdPriceInPaise: 199900,
              earlyBirdEndsAt: new Date('2027-01-15T23:59:59+05:30'),
              gstRatePercent: 18,
              seatLimit: 250,
            },
            {
              name: 'Hands-on 3D Echo Workshop Add-on',
              attendeeCategory: AttendeeCategory.DOCTOR,
              description: 'Limited to 40 participants; includes simulator station',
              priceInPaise: 200000,
              gstRatePercent: 18,
              seatLimit: 40,
              isWorkshopAddon: true,
            },
          ],
        },
        coupons: {
          create: [
            {
              code: 'CARDIO10',
              discountPercent: 10,
              maxUses: 100,
              validFrom: new Date('2026-10-01T00:00:00+05:30'),
              validUntil: new Date('2027-02-10T23:59:59+05:30'),
            },
          ],
        },
        checkinStaff: {
          create: [
            {
              userId: checkinStaffUser.id,
              counterName: 'Desk A — Main Registration',
            },
          ],
        },
      },
      include: { ticketCategories: true },
    });

    // Sample confirmed registration + QR ticket for Dr. Ananya so Check-in and Doctor portal have live data
    const docTicketCat = cardioConf.ticketCategories[0];
    const reg = await prisma.registration.create({
      data: {
        registrationNumber: 'MNX-REG-2027-0001',
        organizationId: verifiedOrg.id,
        conferenceId: cardioConf.id,
        ticketCategoryId: docTicketCat.id,
        userId: doctorUser.id,
        status: RegistrationStatus.CONFIRMED,
        quantity: 1,
        baseAmountInPaise: 499900,
        discountInPaise: 0,
        taxableAmountInPaise: 499900,
        gstAmountInPaise: 89982,
        totalPayableInPaise: 589882,
        platformFeeInPaise: 14997,
        gatewayFeeInPaise: 11798,
        organizerNetShareInPaise: 473105,
        confirmedAt: new Date(),
        attendees: {
          create: {
            fullName: doctorUser.fullName,
            email: doctorUser.email,
            mobile: doctorUser.mobile,
            category: AttendeeCategory.DOCTOR,
            institution: 'KEM Hospital, Mumbai',
            medicalRegistrationNo: 'MMC-2019-77312',
            specialty: 'Cardiology',
          },
        },
      },
      include: { attendees: true },
    });

    await prisma.ticket.create({
      data: {
        ticketNumber: 'TKT-HYD27-0001',
        registrationId: reg.id,
        attendeeId: reg.attendees[0].id,
        conferenceId: cardioConf.id,
        qrToken: signQrToken('TKT-HYD27-0001'),
        status: TicketStatus.ACTIVE,
      },
    });

    await prisma.paymentOrder.create({
      data: {
        organizationId: verifiedOrg.id,
        registrationId: reg.id,
        provider: 'MOCK_RAZORPAY',
        providerOrderId: 'order_seed_hyd27_0001',
        providerPaymentId: 'pay_seed_hyd27_0001',
        amountInPaise: 589882,
        status: PaymentOrderStatus.PAID,
        paidAt: new Date(),
        transactions: {
          create: {
            type: TransactionType.PAYMENT,
            amountInPaise: 589882,
            providerRef: 'pay_seed_hyd27_0001',
          },
        },
      },
    });

    await prisma.invoice.create({
      data: {
        invoiceNumber: 'INV-MNX-2027-0001',
        organizationId: verifiedOrg.id,
        registrationId: reg.id,
        buyerName: doctorUser.fullName,
        buyerEmail: doctorUser.email,
        sellerName: verifiedOrg.name,
        sellerGstin: verifiedOrg.gstin,
        taxableAmountInPaise: 499900,
        gstAmountInPaise: 89982,
        totalAmountInPaise: 589882,
      },
    });
  }

  // Second published conference (Oncology - Mumbai)
  await prisma.conference.upsert({
    where: { slug: 'precision-oncology-conclave-mumbai-2027' },
    update: {},
    create: {
      organizationId: verifiedOrg.id,
      title: 'Precision Oncology & Immunotherapy Conclave 2027',
      slug: 'precision-oncology-conclave-mumbai-2027',
      shortDescription:
        'Multidisciplinary summit on genomic tumor boards, CAR-T advances, and targeted therapies in India.',
      description:
        'Focused academic program bringing medical oncologists, molecular pathologists, and surgical teams together for tumor board case panels.',
      specialty: 'Oncology',
      category: ConferenceCategory.CME,
      mode: ConferenceMode.PHYSICAL,
      status: ConferenceStatus.PUBLISHED,
      approvedAt: new Date(),
      publishedAt: new Date(),
      city: 'Mumbai',
      state: 'Maharashtra',
      venueName: 'Jio World Convention Centre',
      venueAddress: 'Bandra Kurla Complex, Mumbai 400051',
      startsAt: new Date('2027-03-19T08:30:00+05:30'),
      endsAt: new Date('2027-03-20T17:30:00+05:30'),
      registrationOpensAt: new Date('2026-11-01T00:00:00+05:30'),
      registrationClosesAt: new Date('2027-03-17T23:59:00+05:30'),
      refundPolicyText: '50% refund up to 7 days prior to event date.',
      cancellationDeadlineHours: 168,
      cmeAuthorized: false,
      seoTitle: 'Precision Oncology Conclave Mumbai 2027 | MedNexa Events',
      seoDescription: 'Discover agenda and register for Precision Oncology Conclave 2027 in Mumbai.',
      isFeatured: true,
      ticketCategories: {
        create: [
          {
            name: 'Oncologist / Faculty Delegate',
            attendeeCategory: AttendeeCategory.DOCTOR,
            priceInPaise: 400000,
            gstRatePercent: 18,
            seatLimit: 300,
          },
          {
            name: 'Fellow / Resident',
            attendeeCategory: AttendeeCategory.RESIDENT,
            priceInPaise: 150000,
            gstRatePercent: 18,
            seatLimit: 150,
          },
        ],
      },
    },
  });

  // Third conference in SUBMITTED state (for Super Admin Approval queue demo)
  await prisma.conference.upsert({
    where: { slug: 'pediatric-critical-care-workshop-delhi-2027' },
    update: {},
    create: {
      organizationId: verifiedOrg.id,
      title: 'Pediatric Critical Care & Simulation Workshop 2027',
      slug: 'pediatric-critical-care-workshop-delhi-2027',
      shortDescription: 'Intensive 2-day PICU airway, ventilation, and POCUS training workshop.',
      description: 'Hands-on simulation stations for pediatric intensivists and postgraduate trainees.',
      specialty: 'Pediatrics',
      category: ConferenceCategory.WORKSHOP,
      mode: ConferenceMode.PHYSICAL,
      status: ConferenceStatus.SUBMITTED,
      city: 'New Delhi',
      state: 'Delhi',
      venueName: 'India Habitat Centre',
      venueAddress: 'Lodhi Road, New Delhi 110003',
      startsAt: new Date('2027-04-08T09:00:00+05:30'),
      endsAt: new Date('2027-04-09T17:00:00+05:30'),
      registrationOpensAt: new Date('2026-12-20T00:00:00+05:30'),
      registrationClosesAt: new Date('2027-04-05T23:59:00+05:30'),
      refundPolicyText: 'Full refund up to 48 hours before workshop start.',
      cancellationDeadlineHours: 48,
        ticketCategories: {
        create: [
          {
            name: 'Workshop Delegate',
            attendeeCategory: AttendeeCategory.DOCTOR,
            priceInPaise: 350000,
            gstRatePercent: 18,
            seatLimit: 80,
          },
        ],
      },
    },
  });

  // Fourth conference: Neurology (Bengaluru - PUBLISHED)
  const existingNeuro = await prisma.conference.findUnique({
    where: { slug: 'neurology-stroke-summit-bengaluru-2027' },
  });
  if (!existingNeuro) {
    await prisma.conference.create({
      data: {
        organizationId: verifiedOrg.id,
        title: 'National Stroke & Neurocritical Care Summit 2027',
        slug: 'neurology-stroke-summit-bengaluru-2027',
        shortDescription:
          '2-day hybrid summit covering acute stroke thrombolysis, mechanical thrombectomy, and neuro-ICU protocols.',
        description:
          'Leading neurologists, neurointensivists, and interventionists convene in Bengaluru for live imaging case reviews, NIHSS masterclasses, and guideline debates.',
        specialty: 'Neurology',
        category: ConferenceCategory.NATIONAL,
        mode: ConferenceMode.HYBRID,
        status: ConferenceStatus.PUBLISHED,
        approvedAt: new Date(),
        publishedAt: new Date(),
        city: 'Bengaluru',
        state: 'Karnataka',
        venueName: 'NIMHANS Convention Centre',
        venueAddress: 'Hosur Road, Bengaluru 560029',
        timezone: 'Asia/Kolkata',
        startsAt: new Date('2027-05-08T09:00:00+05:30'),
        endsAt: new Date('2027-05-09T17:30:00+05:30'),
        registrationOpensAt: new Date('2026-12-01T00:00:00+05:30'),
        registrationClosesAt: new Date('2027-05-06T23:59:00+05:30'),
        refundPolicyText: '75% refund on cancellations requested at least 72 hours prior to event start.',
        cancellationDeadlineHours: 72,
        cmeAuthorized: true,
        cmeAccreditationNote: '8 CME Credit Hours applied with Karnataka Medical Council.',
        seoTitle: 'National Stroke Summit Bengaluru 2027 | MedNexa Events',
        seoDescription: 'Register for National Stroke & Neurocritical Care Summit 2027 in Bengaluru.',
        isFeatured: true,
        speakers: {
          create: [
            {
              fullName: 'Dr. Arvind Subramanian',
              designation: 'Senior Consultant Neurologist',
              institution: 'NIMHANS, Bengaluru',
              specialty: 'Stroke & Vascular Neurology',
              bio: 'Principal investigator for national acute stroke registry networks.',
              displayOrder: 1,
            },
          ],
        },
        agendaItems: {
          create: [
            {
              dayNumber: 1,
              title: 'Golden Hour Thrombectomy Decision Pathways',
              trackName: 'Acute Stroke',
              hallName: 'Main Auditorium',
              speakerNames: 'Dr. Arvind Subramanian',
              startsAt: new Date('2027-05-08T10:00:00+05:30'),
              endsAt: new Date('2027-05-08T12:00:00+05:30'),
            },
          ],
        },
        ticketCategories: {
          create: [
            {
              name: 'Neurologist / Physician Delegate',
              attendeeCategory: AttendeeCategory.DOCTOR,
              priceInPaise: 550000,
              earlyBirdPriceInPaise: 420000,
              earlyBirdEndsAt: new Date('2027-03-31T23:59:59+05:30'),
              gstRatePercent: 18,
              seatLimit: 400,
            },
            {
              name: 'Virtual Live Stream Pass',
              attendeeCategory: AttendeeCategory.DOCTOR,
              priceInPaise: 150000,
              gstRatePercent: 18,
              seatLimit: 1000,
            },
          ],
        },
        coupons: {
          create: [
            {
              code: 'NEURO15',
              discountPercent: 15,
              maxUses: 150,
              validFrom: new Date('2026-12-01T00:00:00+05:30'),
              validUntil: new Date('2027-05-06T23:59:59+05:30'),
            },
          ],
        },
      },
    });
  }

  // Fifth conference: Orthopedics (Pune - PUBLISHED)
  await prisma.conference.upsert({
    where: { slug: 'orthopedic-arthroscopy-masterclass-pune-2027' },
    update: {},
    create: {
      organizationId: verifiedOrg.id,
      title: 'Arthroscopy & Sports Injury Masterclass 2027',
      slug: 'orthopedic-arthroscopy-masterclass-pune-2027',
      shortDescription:
        'Cadaveric knee & shoulder arthroscopy workshop with live surgical demonstrations in Pune.',
      description:
        'Intensive skill-building workshop designed for orthopedic surgeons and senior residents covering ACL reconstruction, rotator cuff repair, and biologic augmentation.',
      specialty: 'Orthopedics',
      category: ConferenceCategory.WORKSHOP,
      mode: ConferenceMode.PHYSICAL,
      status: ConferenceStatus.PUBLISHED,
      approvedAt: new Date(),
      publishedAt: new Date(),
      city: 'Pune',
      state: 'Maharashtra',
      venueName: 'JW Marriott Convention Hall',
      venueAddress: 'Senapati Bapat Road, Pune 411016',
      startsAt: new Date('2027-06-12T08:30:00+05:30'),
      endsAt: new Date('2027-06-13T17:00:00+05:30'),
      registrationOpensAt: new Date('2026-12-15T00:00:00+05:30'),
      registrationClosesAt: new Date('2027-06-10T23:59:00+05:30'),
      refundPolicyText: '60% refund up to 5 days prior to workshop start.',
      cancellationDeadlineHours: 120,
      cmeAuthorized: true,
      cmeAccreditationNote: '6 CME Credit Hours applied with Maharashtra Medical Council.',
      isFeatured: false,
      ticketCategories: {
        create: [
          {
            name: 'Orthopedic Surgeon (Hands-on)',
            attendeeCategory: AttendeeCategory.DOCTOR,
            priceInPaise: 750000,
            gstRatePercent: 18,
            seatLimit: 100,
          },
          {
            name: 'Resident Observer',
            attendeeCategory: AttendeeCategory.RESIDENT,
            priceInPaise: 300000,
            gstRatePercent: 18,
            seatLimit: 120,
          },
        ],
      },
    },
  });

  // Sixth conference: Internal Medicine / PHYSICON (Nagpur - PUBLISHED)
  await prisma.conference.upsert({
    where: { slug: 'physicon-internal-medicine-congress-nagpur-2027' },
    update: {},
    create: {
      organizationId: verifiedOrg.id,
      title: 'PHYSICON Internal Medicine Annual Congress 2027',
      slug: 'physicon-internal-medicine-congress-nagpur-2027',
      shortDescription:
        'Flagship regional physician congress covering diabetes, infectious diseases, sepsis care, and hypertension.',
      description:
        'Three days of plenary debates, clinical pearls, poster presentations, and hands-on POCUS sessions for practicing physicians and postgraduate trainees.',
      specialty: 'Internal Medicine',
      category: ConferenceCategory.NATIONAL,
      mode: ConferenceMode.PHYSICAL,
      status: ConferenceStatus.PUBLISHED,
      approvedAt: new Date(),
      publishedAt: new Date(),
      city: 'Nagpur',
      state: 'Maharashtra',
      venueName: 'Grand Medical Convention Centre',
      venueAddress: 'Wardha Road, Nagpur 440015',
      startsAt: new Date('2027-07-16T09:00:00+05:30'),
      endsAt: new Date('2027-07-18T18:00:00+05:30'),
      registrationOpensAt: new Date('2026-12-01T00:00:00+05:30'),
      registrationClosesAt: new Date('2027-07-14T23:59:00+05:30'),
      refundPolicyText: '80% refund on cancellations requested 7 days before event start.',
      cancellationDeadlineHours: 168,
      cmeAuthorized: true,
      cmeAccreditationNote: '10 CME Credit Hours applied with Maharashtra Medical Council.',
      isFeatured: true,
      ticketCategories: {
        create: [
          {
            name: 'Physician Delegate',
            attendeeCategory: AttendeeCategory.DOCTOR,
            priceInPaise: 450000,
            earlyBirdPriceInPaise: 350000,
            earlyBirdEndsAt: new Date('2027-05-15T23:59:59+05:30'),
            gstRatePercent: 18,
            seatLimit: 600,
          },
          {
            name: 'PG Trainee / Student',
            attendeeCategory: AttendeeCategory.RESIDENT,
            priceInPaise: 200000,
            gstRatePercent: 18,
            seatLimit: 300,
          },
        ],
      },
    },
  });

  // Seventh conference: Dermatology (Jaipur - PUBLISHED, VIRTUAL)
  await prisma.conference.upsert({
    where: { slug: 'clinical-dermatology-aesthetics-forum-jaipur-2027' },
    update: {},
    create: {
      organizationId: verifiedOrg.id,
      title: 'Clinical Dermatology & Aesthetics Forum 2027',
      slug: 'clinical-dermatology-aesthetics-forum-jaipur-2027',
      shortDescription:
        'Live virtual CME exploring biologic therapies, dermatoscopy, and evidence-based aesthetic procedures.',
      description:
        'Designed for busy dermatologists nationwide featuring interactive Q&A panels, case quizzes, and downloadable e-proceedings.',
      specialty: 'Dermatology',
      category: ConferenceCategory.CME,
      mode: ConferenceMode.VIRTUAL,
      status: ConferenceStatus.PUBLISHED,
      approvedAt: new Date(),
      publishedAt: new Date(),
      city: 'Jaipur',
      state: 'Rajasthan',
      venueName: 'Online (MedNexa Live Stream)',
      venueAddress: 'Virtual Auditorium',
      startsAt: new Date('2027-08-21T10:00:00+05:30'),
      endsAt: new Date('2027-08-21T17:00:00+05:30'),
      registrationOpensAt: new Date('2026-12-10T00:00:00+05:30'),
      registrationClosesAt: new Date('2027-08-20T23:59:00+05:30'),
      refundPolicyText: 'Full refund up to 24 hours before live stream.',
      cancellationDeadlineHours: 24,
      cmeAuthorized: false,
      isFeatured: false,
      ticketCategories: {
        create: [
          {
            name: 'Virtual Delegate Pass',
            attendeeCategory: AttendeeCategory.DOCTOR,
            priceInPaise: 120000,
            gstRatePercent: 18,
            seatLimit: 1000,
          },
          {
            name: 'Resident Complimentary Access',
            attendeeCategory: AttendeeCategory.RESIDENT,
            priceInPaise: 0,
            gstRatePercent: 0,
            seatLimit: 500,
            isComplimentary: true,
          },
        ],
      },
    },
  });

  // Eighth conference: DRAFT for Organizer CRM workflow demo
  await prisma.conference.upsert({
    where: { slug: 'echo-cardiac-imaging-bootcamp-chennai-2027' },
    update: {},
    create: {
      organizationId: verifiedOrg.id,
      title: 'Echo & Cardiac Imaging Boot Camp 2027',
      slug: 'echo-cardiac-imaging-bootcamp-chennai-2027',
      shortDescription:
        'Hands-on transthoracic & transesophageal echo interpretation course for residents and fellows.',
      description:
        'Draft program awaiting final speaker lineup before submission to Super Admin review.',
      specialty: 'Cardiology',
      category: ConferenceCategory.WORKSHOP,
      mode: ConferenceMode.PHYSICAL,
      status: ConferenceStatus.DRAFT,
      city: 'Chennai',
      state: 'Tamil Nadu',
      venueName: 'Chennai Trade Centre',
      venueAddress: 'Nandambakkam, Chennai 600089',
      startsAt: new Date('2027-09-18T09:00:00+05:30'),
      endsAt: new Date('2027-09-19T17:00:00+05:30'),
      registrationOpensAt: new Date('2027-01-01T00:00:00+05:30'),
      registrationClosesAt: new Date('2027-09-16T23:59:00+05:30'),
      refundPolicyText: '50% refund up to 72 hours before workshop.',
      cancellationDeadlineHours: 72,
      ticketCategories: {
        create: [
          {
            name: 'Boot Camp Delegate',
            attendeeCategory: AttendeeCategory.DOCTOR,
            priceInPaise: 400000,
            gstRatePercent: 18,
            seatLimit: 60,
          },
        ],
      },
    },
  });

  console.log('Seed completed successfully (8 conferences across Cardiology, Oncology, Pediatrics, Neurology, Orthopedics, Internal Medicine & Dermatology).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
