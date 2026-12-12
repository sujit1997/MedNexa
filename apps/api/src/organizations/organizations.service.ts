import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  OrganizationType,
  OrganizationVerificationStatus,
  PlatformRole,
} from '@prisma/client';
import { canTransitionOrganizationStatus } from '@mednexa/shared';
import { AuditService } from '../audit/audit.module';
import { AuthenticatedUser } from '../common/auth.decorators';
import { PrismaService } from '../prisma/prisma.module';

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) +
    '-' +
    Math.random().toString(36).slice(2, 6)
  );
}

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createOrganization(
    user: AuthenticatedUser,
    input: {
      name: string;
      type: OrganizationType;
      addressLine1: string;
      city: string;
      state: string;
      pincode: string;
      authorizedRepName: string;
      authorizedRepDesignation: string;
      authorizedRepEmail: string;
      authorizedRepMobile: string;
      gstin?: string;
      pan?: string;
      bankAccountName?: string;
      bankAccountNumberLast4?: string;
      bankIfsc?: string;
    },
  ) {
    const org = await this.prisma.organization.create({
      data: {
        name: input.name,
        slug: slugify(input.name),
        type: input.type,
        verificationStatus: OrganizationVerificationStatus.UNDER_REVIEW,
        addressLine1: input.addressLine1,
        city: input.city,
        state: input.state,
        pincode: input.pincode,
        authorizedRepName: input.authorizedRepName,
        authorizedRepDesignation: input.authorizedRepDesignation,
        authorizedRepEmail: input.authorizedRepEmail,
        authorizedRepMobile: input.authorizedRepMobile,
        gstin: input.gstin || null,
        pan: input.pan || null,
        bankAccountName: input.bankAccountName || null,
        bankAccountNumberLast4: input.bankAccountNumberLast4 || null,
        bankIfsc: input.bankIfsc || null,
        members: {
          create: {
            userId: user.userId,
            role: PlatformRole.ORGANIZER_ADMIN,
          },
        },
      },
      include: { members: true, documents: true },
    });

    await this.prisma.user.update({
      where: { id: user.userId },
      data: { primaryRole: PlatformRole.ORGANIZER_ADMIN },
    });

    await this.auditService.log({
      actorUserId: user.userId,
      organizationId: org.id,
      entityType: 'Organization',
      entityId: org.id,
      action: 'ORGANIZATION_CREATED',
      details: { name: org.name, type: org.type },
    });

    return org;
  }

  async getMyOrganizations(userId: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId, isActive: true },
      include: {
        organization: {
          include: {
            documents: true,
            verificationLogs: { orderBy: { createdAt: 'desc' }, take: 5 },
          },
        },
      },
    });
    return memberships.map((m) => ({ ...m.organization, memberRole: m.role }));
  }

  async addDocument(
    user: AuthenticatedUser,
    organizationId: string,
    input: { docType: string; fileName: string; fileUrl: string },
  ) {
    await this.assertOrgMembership(user, organizationId);
    const doc = await this.prisma.organizationDocument.create({
      data: {
        organizationId,
        docType: input.docType,
        fileName: input.fileName,
        fileUrl: input.fileUrl,
      },
    });

    // If correction was requested, resubmit for Super Admin review automatically
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    if (org.verificationStatus === OrganizationVerificationStatus.CORRECTION_REQUESTED) {
      await this.prisma.organization.update({
        where: { id: organizationId },
        data: { verificationStatus: OrganizationVerificationStatus.UNDER_REVIEW },
      });
    }
    return doc;
  }

  async reviewOrganization(
    admin: AuthenticatedUser,
    organizationId: string,
    decision: 'VERIFIED' | 'CORRECTION_REQUESTED' | 'REJECTED' | 'SUSPENDED',
    reason?: string,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    const targetStatus = decision as OrganizationVerificationStatus;
    if (
      !canTransitionOrganizationStatus(org.verificationStatus as any, targetStatus as any)
    ) {
      throw new BadRequestException(
        `Cannot transition organization from ${org.verificationStatus} to ${targetStatus}`,
      );
    }

    if (
      (targetStatus === OrganizationVerificationStatus.REJECTED ||
        targetStatus === OrganizationVerificationStatus.CORRECTION_REQUESTED) &&
      (!reason || reason.trim().length < 5)
    ) {
      throw new BadRequestException('A clear reason is required when rejecting or requesting corrections');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.organization.update({
        where: { id: organizationId },
        data: {
          verificationStatus: targetStatus,
          verificationNotes: reason ?? null,
          verifiedAt: targetStatus === OrganizationVerificationStatus.VERIFIED ? new Date() : org.verifiedAt,
          verifiedByUserId:
            targetStatus === OrganizationVerificationStatus.VERIFIED ? admin.userId : org.verifiedByUserId,
        },
      });

      await tx.organizationVerificationLog.create({
        data: {
          organizationId,
          fromStatus: org.verificationStatus,
          toStatus: targetStatus,
          reason: reason ?? null,
          reviewedById: admin.userId,
        },
      });

      return next;
    });

    await this.auditService.log({
      actorUserId: admin.userId,
      organizationId,
      entityType: 'Organization',
      entityId: organizationId,
      action: `ORGANIZATION_${targetStatus}`,
      details: { fromStatus: org.verificationStatus, toStatus: targetStatus, reason },
    });

    return updated;
  }

  async assertOrgMembership(user: AuthenticatedUser, organizationId: string) {
    if (user.primaryRole === PlatformRole.SUPER_ADMIN) {
      return;
    }
    const member = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.userId } },
    });
    if (!member || !member.isActive) {
      throw new ForbiddenException('You do not have access to this organization');
    }
  }
}
