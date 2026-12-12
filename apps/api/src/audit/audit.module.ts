import { Global, Injectable, Module } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';

export interface AuditEntryInput {
  actorUserId?: string;
  organizationId?: string;
  entityType: string;
  entityId: string;
  action: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntryInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        actorUserId: entry.actorUserId,
        organizationId: entry.organizationId,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        details: entry.details as Prisma.InputJsonValue | undefined,
        ipAddress: entry.ipAddress,
      },
    });
  }

  async listRecent(organizationId?: string, limit = 50) {
    return this.prisma.auditLog.findMany({
      where: organizationId ? { organizationId } : undefined,
      include: {
        actor: {
          select: { id: true, fullName: true, email: true, primaryRole: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 200),
    });
  }
}

@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
