import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttendeeCategory,
  ConferenceCategory,
  ConferenceMode,
  ConferenceStatus,
  OrganizationVerificationStatus,
  PlatformRole,
  Prisma,
} from '@prisma/client';
import { canTransitionConferenceStatus } from '@mednexa/shared';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/auth.decorators';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../prisma/prisma.module';

function makeSlug(title: string, city: string): string {
  const base = `${title}-${city}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

@Injectable()
export class ConferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizationsService: OrganizationsService,
    private readonly auditService: AuditService,
  ) {}

  async listPublic(filters: {
    q?: string;
    specialty?: string;
    city?: string;
    state?: string;
    mode?: ConferenceMode;
    openOnly?: boolean;
    featured?: boolean;
  }) {
    const now = new Date();
    const where: Prisma.ConferenceWhereInput = {
      status: ConferenceStatus.PUBLISHED,
      ...(filters.specialty ? { specialty: { equals: filters.specialty, mode: 'insensitive' } } : {}),
      ...(filters.city ? { city: { contains: filters.city, mode: 'insensitive' } } : {}),
      ...(filters.state ? { state: { contains: filters.state, mode: 'insensitive' } } : {}),
      ...(filters.mode ? { mode: filters.mode } : {}),
      ...(filters.featured ? { isFeatured: true } : {}),
      ...(filters.openOnly
        ? {
            registrationOpensAt: { lte: now },
            registrationClosesAt: { gte: now },
          }
        : {}),
      ...(filters.q
        ? {
            OR: [
              { title: { contains: filters.q, mode: 'insensitive' } },
              { shortDescription: { contains: filters.q, mode: 'insensitive' } },
              { specialty: { contains: filters.q, mode: 'insensitive' } },
              { city: { contains: filters.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    return this.prisma.conference.findMany({
      where,
      include: {
        organization: {
          select: { id: true, name: true, type: true, verificationStatus: true },
        },
        ticketCategories: {
          where: { isActive: true },
          orderBy: { priceInPaise: 'asc' },
        },
      },
      orderBy: [{ isFeatured: 'desc' }, { startsAt: 'asc' }],
    });
  }

  async getPublicBySlug(slug: string) {
    const conference = await this.prisma.conference.findUnique({
      where: { slug },
      include: {
        organization: {
          select: { id: true, name: true, type: true, verificationStatus: true, city: true, state: true },
        },
        speakers: { orderBy: { displayOrder: 'asc' } },
        agendaItems: { orderBy: [{ dayNumber: 'asc' }, { startsAt: 'asc' }] },
        ticketCategories: { where: { isActive: true }, orderBy: { priceInPaise: 'asc' } },
      },
    });

    if (!conference || conference.status !== ConferenceStatus.PUBLISHED) {
      throw new NotFoundException('Published conference not found');
    }

    return conference;
  }

  async getSitemapEntries() {
    return this.prisma.conference.findMany({
      where: { status: ConferenceStatus.PUBLISHED },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async listOrganizerConferences(user: AuthenticatedUser, organizationId?: string) {
    const orgMemberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.userId, isActive: true },
      select: { organizationId: true },
    });
    const allowedOrgIds = orgMemberships.map((m) => m.organizationId);

    if (organizationId && user.primaryRole !== PlatformRole.SUPER_ADMIN) {
      if (!allowedOrgIds.includes(organizationId)) {
        throw new ForbiddenException('Access denied to organization conferences');
      }
    }

    return this.prisma.conference.findMany({
      where:
        user.primaryRole === PlatformRole.SUPER_ADMIN
          ? organizationId
            ? { organizationId }
            : undefined
          : { organizationId: organizationId ? organizationId : { in: allowedOrgIds } },
      include: {
        organization: { select: { id: true, name: true, verificationStatus: true } },
        ticketCategories: true,
        _count: { select: { registrations: true, checkinRecords: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createConference(
    user: AuthenticatedUser,
    organizationId: string,
    input: {
      title: string;
      slug?: string;
      shortDescription: string;
      description: string;
      specialty: string;
      category: ConferenceCategory;
      mode: ConferenceMode;
      city: string;
      state: string;
      venueName?: string;
      venueAddress?: string;
      timezone: string;
      startsAt: string;
      endsAt: string;
      registrationOpensAt: string;
      registrationClosesAt: string;
      refundPolicyText: string;
      cancellationDeadlineHours: number;
      cmeAuthorized: boolean;
      cmeAccreditationNote?: string;
    },
  ) {
    await this.organizationsService.assertOrgMembership(user, organizationId);

    if (new Date(input.endsAt) <= new Date(input.startsAt)) {
      throw new BadRequestException('Conference end date must be after start date');
    }

    const slug = input.slug || makeSlug(input.title, input.city);

    const conf = await this.prisma.conference.create({
      data: {
        organizationId,
        title: input.title,
        slug,
        shortDescription: input.shortDescription,
        description: input.description,
        specialty: input.specialty,
        category: input.category,
        mode: input.mode,
        status: ConferenceStatus.DRAFT,
        city: input.city,
        state: input.state,
        venueName: input.venueName,
        venueAddress: input.venueAddress,
        timezone: input.timezone || 'Asia/Kolkata',
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
        registrationOpensAt: new Date(input.registrationOpensAt),
        registrationClosesAt: new Date(input.registrationClosesAt),
        refundPolicyText: input.refundPolicyText,
        cancellationDeadlineHours: input.cancellationDeadlineHours,
        cmeAuthorized: input.cmeAuthorized,
        cmeAccreditationNote: input.cmeAuthorized ? input.cmeAccreditationNote : null,
        seoTitle: `${input.title} | MedNexa Events`,
        seoDescription: input.shortDescription,
      },
    });

    await this.auditService.log({
      actorUserId: user.userId,
      organizationId,
      entityType: 'Conference',
      entityId: conf.id,
      action: 'CONFERENCE_CREATED',
      details: { title: conf.title, slug: conf.slug },
    });

    return conf;
  }

  async addTicketCategory(
    user: AuthenticatedUser,
    conferenceId: string,
    input: {
      name: string;
      attendeeCategory: AttendeeCategory;
      description?: string;
      priceInPaise: number;
      earlyBirdPriceInPaise?: number;
      earlyBirdEndsAt?: string;
      memberPriceInPaise?: number;
      gstRatePercent: number;
      seatLimit: number;
      isWorkshopAddon: boolean;
      isComplimentary: boolean;
    },
  ) {
    const conf = await this.assertConferenceAccess(user, conferenceId);
    return this.prisma.ticketCategory.create({
      data: {
        conferenceId: conf.id,
        name: input.name,
        attendeeCategory: input.attendeeCategory,
        description: input.description,
        priceInPaise: input.isComplimentary ? 0 : input.priceInPaise,
        earlyBirdPriceInPaise: input.earlyBirdPriceInPaise,
        earlyBirdEndsAt: input.earlyBirdEndsAt ? new Date(input.earlyBirdEndsAt) : null,
        memberPriceInPaise: input.memberPriceInPaise,
        gstRatePercent: input.gstRatePercent,
        seatLimit: input.seatLimit,
        isWorkshopAddon: input.isWorkshopAddon,
        isComplimentary: input.isComplimentary,
      },
    });
  }

  async addCoupon(
    user: AuthenticatedUser,
    conferenceId: string,
    input: {
      code: string;
      discountPercent?: number;
      discountFlatInPaise?: number;
      maxUses: number;
      validFrom: string;
      validUntil: string;
    },
  ) {
    const conf = await this.assertConferenceAccess(user, conferenceId);
    return this.prisma.coupon.create({
      data: {
        conferenceId: conf.id,
        code: input.code.toUpperCase().trim(),
        discountPercent: input.discountPercent,
        discountFlatInPaise: input.discountFlatInPaise,
        maxUses: input.maxUses,
        validFrom: new Date(input.validFrom),
        validUntil: new Date(input.validUntil),
      },
    });
  }

  async addAgendaItem(
    user: AuthenticatedUser,
    conferenceId: string,
    input: {
      dayNumber: number;
      title: string;
      description?: string;
      trackName?: string;
      hallName?: string;
      speakerNames?: string;
      startsAt: string;
      endsAt: string;
    },
  ) {
    const conf = await this.assertConferenceAccess(user, conferenceId);
    return this.prisma.conferenceAgendaItem.create({
      data: {
        conferenceId: conf.id,
        dayNumber: input.dayNumber || 1,
        title: input.title,
        description: input.description,
        trackName: input.trackName,
        hallName: input.hallName,
        speakerNames: input.speakerNames,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
      },
    });
  }

  async addSpeaker(
    user: AuthenticatedUser,
    conferenceId: string,
    input: {
      fullName: string;
      designation: string;
      institution: string;
      specialty?: string;
      bio?: string;
    },
  ) {
    const conf = await this.assertConferenceAccess(user, conferenceId);
    return this.prisma.conferenceSpeaker.create({
      data: {
        conferenceId: conf.id,
        fullName: input.fullName,
        designation: input.designation,
        institution: input.institution,
        specialty: input.specialty,
        bio: input.bio,
      },
    });
  }

  async submitForApproval(user: AuthenticatedUser, conferenceId: string) {
    const conf = await this.prisma.conference.findUnique({
      where: { id: conferenceId },
      include: { organization: true, ticketCategories: true },
    });
    if (!conf) throw new NotFoundException('Conference not found');
    await this.organizationsService.assertOrgMembership(user, conf.organizationId);

    if (conf.organization.verificationStatus !== OrganizationVerificationStatus.VERIFIED) {
      throw new BadRequestException(
        'Organization must be VERIFIED by Super Admin before submitting a conference',
      );
    }
    if (conf.ticketCategories.length === 0) {
      throw new BadRequestException('Add at least one ticket category before submitting for approval');
    }
    if (!canTransitionConferenceStatus(conf.status as any, ConferenceStatus.SUBMITTED as any)) {
      throw new BadRequestException(`Cannot submit conference from ${conf.status} state`);
    }

    const updated = await this.prisma.conference.update({
      where: { id: conferenceId },
      data: { status: ConferenceStatus.SUBMITTED },
    });

    await this.auditService.log({
      actorUserId: user.userId,
      organizationId: conf.organizationId,
      entityType: 'Conference',
      entityId: conf.id,
      action: 'CONFERENCE_SUBMITTED',
    });

    return updated;
  }

  async reviewConference(
    admin: AuthenticatedUser,
    conferenceId: string,
    decision: 'APPROVED' | 'CORRECTION_REQUESTED',
    notes?: string,
  ) {
    const conf = await this.prisma.conference.findUnique({
      where: { id: conferenceId },
      include: { organization: true },
    });
    if (!conf) throw new NotFoundException('Conference not found');

    const nextStatus = decision as ConferenceStatus;
    if (!canTransitionConferenceStatus(conf.status as any, nextStatus as any)) {
      throw new BadRequestException(`Cannot transition conference from ${conf.status} to ${nextStatus}`);
    }
    if (nextStatus === ConferenceStatus.APPROVED && conf.organization.verificationStatus !== OrganizationVerificationStatus.VERIFIED) {
      throw new BadRequestException('Cannot approve conference for an unverified organization');
    }

    const updated = await this.prisma.conference.update({
      where: { id: conferenceId },
      data: {
        status: nextStatus,
        approvalNotes: notes ?? null,
        approvedAt: nextStatus === ConferenceStatus.APPROVED ? new Date() : conf.approvedAt,
      },
    });

    await this.auditService.log({
      actorUserId: admin.userId,
      organizationId: conf.organizationId,
      entityType: 'Conference',
      entityId: conf.id,
      action: `CONFERENCE_${nextStatus}`,
      details: { notes },
    });

    return updated;
  }

  async publishConference(user: AuthenticatedUser, conferenceId: string) {
    const conf = await this.prisma.conference.findUnique({
      where: { id: conferenceId },
      include: { organization: true },
    });
    if (!conf) throw new NotFoundException('Conference not found');
    await this.organizationsService.assertOrgMembership(user, conf.organizationId);

    if (conf.organization.verificationStatus !== OrganizationVerificationStatus.VERIFIED) {
      throw new BadRequestException('Unverified organizations cannot publish conferences');
    }
    if (!canTransitionConferenceStatus(conf.status as any, ConferenceStatus.PUBLISHED as any)) {
      throw new BadRequestException(
        `Conference must be APPROVED before publishing (current state: ${conf.status})`,
      );
    }

    const updated = await this.prisma.conference.update({
      where: { id: conferenceId },
      data: {
        status: ConferenceStatus.PUBLISHED,
        publishedAt: new Date(),
      },
    });

    await this.auditService.log({
      actorUserId: user.userId,
      organizationId: conf.organizationId,
      entityType: 'Conference',
      entityId: conf.id,
      action: 'CONFERENCE_PUBLISHED',
    });

    return updated;
  }

  async assertConferenceAccess(user: AuthenticatedUser, conferenceId: string) {
    const conf = await this.prisma.conference.findUnique({ where: { id: conferenceId } });
    if (!conf) throw new NotFoundException('Conference not found');
    await this.organizationsService.assertOrgMembership(user, conf.organizationId);
    return conf;
  }
}
