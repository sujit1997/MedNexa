import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ConferenceStatus,
  PlatformRole,
  RefundStatus,
  RegistrationStatus,
  TicketStatus,
} from '@prisma/client';
import { AuthModule } from '../auth/auth.module';
import { AuthenticatedUser, CurrentUser } from '../common/auth.decorators';
import { JwtAuthGuard } from '../common/auth.guards';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrganizerOverview(user: AuthenticatedUser, organizationId?: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.userId, isActive: true },
      select: { organizationId: true },
    });
    const orgIds =
      organizationId && memberships.some((m) => m.organizationId === organizationId)
        ? [organizationId]
        : user.primaryRole === PlatformRole.SUPER_ADMIN && organizationId
          ? [organizationId]
          : memberships.map((m) => m.organizationId);

    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);

    const [conferences, registrations, pendingRefunds] = await Promise.all([
      this.prisma.conference.findMany({
        where: { organizationId: { in: orgIds } },
        select: { id: true, status: true, startsAt: true, endsAt: true, title: true },
      }),
      this.prisma.registration.findMany({
        where: { organizationId: { in: orgIds } },
        include: {
          ticketCategory: { select: { name: true, attendeeCategory: true } },
          tickets: { select: { status: true } },
        },
      }),
      this.prisma.refundRequest.findMany({
        where: {
          status: RefundStatus.REQUESTED,
          registration: { organizationId: { in: orgIds } },
        },
        include: {
          registration: {
            select: {
              registrationNumber: true,
              totalPayableInPaise: true,
              conference: { select: { title: true } },
              user: { select: { fullName: true, email: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const upcomingEvents = conferences.filter((c) => c.endsAt >= now && c.status !== ConferenceStatus.CANCELLED).length;
    const completedEvents = conferences.filter((c) => c.endsAt < now).length;
    const registrationsToday = registrations.filter((r) => r.createdAt >= startOfDay).length;
    const paidRegistrations = registrations.filter(
      (r) => r.status === RegistrationStatus.CONFIRMED || r.status === RegistrationStatus.REFUND_REQUESTED,
    );
    const pendingPayments = registrations.filter((r) => r.status === RegistrationStatus.PENDING_PAYMENT).length;
    const refundedRegistrations = registrations.filter((r) => r.status === RegistrationStatus.REFUNDED);

    const grossRevenueInPaise = paidRegistrations.reduce((s, r) => s + r.totalPayableInPaise, 0);
    const refundsInPaise = refundedRegistrations.reduce((s, r) => s + r.totalPayableInPaise, 0);

    const allTickets = paidRegistrations.flatMap((r) => r.tickets);
    const checkedInTickets = allTickets.filter((t) => t.status === TicketStatus.CHECKED_IN).length;
    const attendanceRatePercent =
      allTickets.length > 0 ? Math.round((checkedInTickets / allTickets.length) * 100) : 0;

    const categoryBreakdown: Record<string, number> = {};
    for (const r of paidRegistrations) {
      const key = r.ticketCategory.attendeeCategory;
      categoryBreakdown[key] = (categoryBreakdown[key] || 0) + r.quantity;
    }

    return {
      totalEvents: conferences.length,
      upcomingEvents,
      completedEvents,
      registrationsToday,
      totalPaidRegistrations: paidRegistrations.length,
      pendingPayments,
      grossRevenueInPaise,
      refundsInPaise,
      attendanceRatePercent,
      pendingRefundRequestsCount: pendingRefunds.length,
      pendingRefunds,
      categoryBreakdown,
    };
  }
}

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('organizer')
  organizerOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.analyticsService.getOrganizerOverview(user, organizationId);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
