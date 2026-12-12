import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRole, RegistrationStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { Roles } from '../common/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/auth.guards';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getPlatformOverview() {
    const [
      totalUsers,
      totalOrganizations,
      organizations,
      conferences,
      paidRegs,
      refundRequests,
      auditLogs,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.organization.count(),
      this.prisma.organization.findMany({
        include: {
          documents: true,
          _count: { select: { conferences: true, members: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.conference.findMany({
        include: {
          organization: { select: { id: true, name: true, verificationStatus: true } },
          _count: { select: { registrations: true, ticketCategories: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.registration.findMany({
        where: { status: RegistrationStatus.CONFIRMED },
        select: { totalPayableInPaise: true, platformFeeInPaise: true },
      }),
      this.prisma.refundRequest.findMany({
        include: {
          registration: {
            select: {
              registrationNumber: true,
              conference: { select: { title: true } },
              user: { select: { fullName: true, email: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.auditService.listRecent(undefined, 50),
    ]);

    return {
      kpis: {
        totalUsers,
        totalOrganizations,
        totalConferences: conferences.length,
        confirmedRegistrations: paidRegs.length,
        totalGmvInPaise: paidRegs.reduce((s, r) => s + r.totalPayableInPaise, 0),
        platformRevenueInPaise: paidRegs.reduce((s, r) => s + r.platformFeeInPaise, 0),
      },
      organizations,
      conferences,
      refundRequests,
      auditLogs,
    };
  }

  async getAuditLogs(limit = 50) {
    return this.auditService.listRecent(undefined, limit);
  }
}

@ApiTags('Super Admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(PlatformRole.SUPER_ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('overview')
  overview() {
    return this.adminService.getPlatformOverview();
  }

  @Get('audit-logs')
  auditLogs(@Query('limit') limit?: string) {
    return this.adminService.getAuditLogs(limit ? Number(limit) : 50);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
