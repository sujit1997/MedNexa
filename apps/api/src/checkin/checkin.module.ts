import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
  Body,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CheckinResult,
  PlatformRole,
  RegistrationStatus,
  TicketStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { AuthenticatedUser, CurrentUser } from '../common/auth.decorators';
import { JwtAuthGuard } from '../common/auth.guards';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class CheckinService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async assertCheckinStaffAccess(user: AuthenticatedUser, conferenceId: string) {
    if (user.primaryRole === PlatformRole.SUPER_ADMIN) return;

    const conf = await this.prisma.conference.findUnique({ where: { id: conferenceId } });
    if (!conf) throw new NotFoundException('Conference not found');

    const [orgMember, staffAssignment] = await Promise.all([
      this.prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId: conf.organizationId, userId: user.userId },
        },
      }),
      this.prisma.checkinStaffAssignment.findUnique({
        where: { conferenceId_userId: { conferenceId, userId: user.userId } },
      }),
    ]);

    if (!orgMember?.isActive && !staffAssignment?.isActive) {
      throw new ForbiddenException('You are not authorized to check in attendees for this conference');
    }
  }

  async getAssignedConferences(user: AuthenticatedUser) {
    if (user.primaryRole === PlatformRole.SUPER_ADMIN) {
      return this.prisma.conference.findMany({
        orderBy: { startsAt: 'asc' },
        select: { id: true, title: true, slug: true, city: true, startsAt: true, status: true },
      });
    }

    const [memberships, assignments] = await Promise.all([
      this.prisma.organizationMember.findMany({
        where: { userId: user.userId, isActive: true },
        select: { organizationId: true },
      }),
      this.prisma.checkinStaffAssignment.findMany({
        where: { userId: user.userId, isActive: true },
        select: { conferenceId: true },
      }),
    ]);

    return this.prisma.conference.findMany({
      where: {
        OR: [
          { organizationId: { in: memberships.map((m) => m.organizationId) } },
          { id: { in: assignments.map((a) => a.conferenceId) } },
        ],
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, title: true, slug: true, city: true, startsAt: true, status: true },
    });
  }

  /**
   * Event-day QR check-in (Workflow E):
   * - Atomic duplicate-scan prevention across simultaneous counters.
   * - Rejects cancelled, refunded, unpaid, or wrong-event tickets.
   */
  async scanTicket(
    staff: AuthenticatedUser,
    input: { conferenceId: string; qrOrTicket: string; counterName?: string },
  ) {
    await this.assertCheckinStaffAccess(staff, input.conferenceId);
    const token = input.qrOrTicket.trim();
    const counterName = input.counterName || 'Counter 1';

    const ticket = await this.prisma.ticket.findFirst({
      where: {
        OR: [{ qrToken: token }, { ticketNumber: token }],
      },
      include: {
        attendee: true,
        registration: {
          include: { ticketCategory: { select: { name: true, attendeeCategory: true } } },
        },
        checkinRecords: {
          where: { result: CheckinResult.SUCCESS },
          orderBy: { scannedAt: 'asc' },
          take: 1,
        },
      },
    });

    if (!ticket) {
      await this.prisma.checkinRecord.create({
        data: {
          conferenceId: input.conferenceId,
          scannedToken: token,
          scannedByUserId: staff.userId,
          counterName,
          result: CheckinResult.INVALID_TICKET,
          notes: 'No matching ticket found',
        },
      });
      return { valid: false, result: CheckinResult.INVALID_TICKET, message: 'Invalid or unknown QR ticket' };
    }

    if (ticket.conferenceId !== input.conferenceId) {
      await this.prisma.checkinRecord.create({
        data: {
          conferenceId: input.conferenceId,
          ticketId: ticket.id,
          scannedToken: token,
          scannedByUserId: staff.userId,
          counterName,
          result: CheckinResult.WRONG_EVENT,
          notes: 'Ticket belongs to a different conference',
        },
      });
      return { valid: false, result: CheckinResult.WRONG_EVENT, message: 'Ticket belongs to another conference' };
    }

    if (
      ticket.status === TicketStatus.CANCELLED ||
      ticket.status === TicketStatus.REVOKED ||
      ticket.registration.status === RegistrationStatus.CANCELLED ||
      ticket.registration.status === RegistrationStatus.REFUNDED
    ) {
      await this.prisma.checkinRecord.create({
        data: {
          conferenceId: input.conferenceId,
          ticketId: ticket.id,
          scannedToken: token,
          scannedByUserId: staff.userId,
          counterName,
          result: CheckinResult.CANCELLED_OR_REFUNDED,
          notes: 'Cancelled or refunded ticket cannot be checked in',
        },
      });
      return {
        valid: false,
        result: CheckinResult.CANCELLED_OR_REFUNDED,
        message: 'Ticket has been cancelled or refunded',
        attendee: ticket.attendee,
      };
    }

    if (ticket.registration.status !== RegistrationStatus.CONFIRMED) {
      await this.prisma.checkinRecord.create({
        data: {
          conferenceId: input.conferenceId,
          ticketId: ticket.id,
          scannedToken: token,
          scannedByUserId: staff.userId,
          counterName,
          result: CheckinResult.UNPAID_REGISTRATION,
          notes: `Registration status is ${ticket.registration.status}`,
        },
      });
      return {
        valid: false,
        result: CheckinResult.UNPAID_REGISTRATION,
        message: 'Registration payment is not confirmed',
      };
    }

    // Atomic check-and-mark inside transaction so two counters cannot check in the same ticket concurrently
    const outcome = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.updateMany({
        where: { id: ticket.id, status: TicketStatus.ACTIVE },
        data: { status: TicketStatus.CHECKED_IN },
      });

      if (updated.count === 0) {
        await tx.checkinRecord.create({
          data: {
            conferenceId: input.conferenceId,
            ticketId: ticket.id,
            scannedToken: token,
            scannedByUserId: staff.userId,
            counterName,
            result: CheckinResult.DUPLICATE_SCAN,
            notes: 'Already checked in earlier',
          },
        });
        const firstScan = ticket.checkinRecords[0];
        return {
          valid: false,
          result: CheckinResult.DUPLICATE_SCAN,
          message: firstScan
            ? `Duplicate scan! Already checked in at ${firstScan.counterName} on ${firstScan.scannedAt.toISOString()}`
            : 'Duplicate scan! Ticket already checked in.',
          attendee: ticket.attendee,
          ticketNumber: ticket.ticketNumber,
          ticketCategory: ticket.registration.ticketCategory.name,
        };
      }

      const record = await tx.checkinRecord.create({
        data: {
          conferenceId: input.conferenceId,
          ticketId: ticket.id,
          scannedToken: token,
          scannedByUserId: staff.userId,
          counterName,
          result: CheckinResult.SUCCESS,
        },
      });

      return {
        valid: true,
        result: CheckinResult.SUCCESS,
        message: 'Check-in recorded successfully',
        checkedInAt: record.scannedAt,
        attendee: ticket.attendee,
        ticketNumber: ticket.ticketNumber,
        ticketCategory: ticket.registration.ticketCategory.name,
      };
    });

    await this.auditService.log({
      actorUserId: staff.userId,
      entityType: 'Ticket',
      entityId: ticket.id,
      action: `CHECKIN_${outcome.result}`,
      details: { conferenceId: input.conferenceId, counterName },
    });

    return outcome;
  }

  async lookupAttendees(staff: AuthenticatedUser, conferenceId: string, q: string) {
    await this.assertCheckinStaffAccess(staff, conferenceId);
    const query = q.trim();
    return this.prisma.ticket.findMany({
      where: {
        conferenceId,
        OR: [
          { ticketNumber: { contains: query, mode: 'insensitive' } },
          { attendee: { fullName: { contains: query, mode: 'insensitive' } } },
          { attendee: { email: { contains: query, mode: 'insensitive' } } },
          { attendee: { mobile: { contains: query, mode: 'insensitive' } } },
        ],
      },
      include: {
        attendee: true,
        registration: {
          select: {
            registrationNumber: true,
            status: true,
            ticketCategory: { select: { name: true } },
          },
        },
      },
      take: 25,
    });
  }

  async getDashboard(staff: AuthenticatedUser, conferenceId: string) {
    await this.assertCheckinStaffAccess(staff, conferenceId);
    const [totalTickets, checkedInCount, recentScans] = await Promise.all([
      this.prisma.ticket.count({
        where: { conferenceId, status: { in: [TicketStatus.ACTIVE, TicketStatus.CHECKED_IN] } },
      }),
      this.prisma.ticket.count({
        where: { conferenceId, status: TicketStatus.CHECKED_IN },
      }),
      this.prisma.checkinRecord.findMany({
        where: { conferenceId },
        include: {
          ticket: {
            include: {
              attendee: { select: { fullName: true, category: true } },
            },
          },
          scannedBy: { select: { fullName: true } },
        },
        orderBy: { scannedAt: 'desc' },
        take: 20,
      }),
    ]);

    return {
      conferenceId,
      totalValidTickets: totalTickets,
      checkedInCount,
      attendanceRatePercent: totalTickets > 0 ? Math.round((checkedInCount / totalTickets) * 100) : 0,
      recentScans,
    };
  }

  async exportCheckinsCsv(staff: AuthenticatedUser, conferenceId: string) {
    await this.assertCheckinStaffAccess(staff, conferenceId);
    const records = await this.prisma.checkinRecord.findMany({
      where: { conferenceId },
      include: {
        ticket: { include: { attendee: true } },
        scannedBy: { select: { fullName: true } },
      },
      orderBy: { scannedAt: 'desc' },
    });

    const header = ['ScannedAt', 'Result', 'Counter', 'TicketNumber', 'Attendee', 'ScannedBy'].join(',');
    const lines = records.map((r) =>
      [
        r.scannedAt.toISOString(),
        r.result,
        `"${r.counterName}"`,
        r.ticket?.ticketNumber ?? 'N/A',
        `"${r.ticket?.attendee.fullName ?? 'Unknown'}"`,
        `"${r.scannedBy.fullName}"`,
      ].join(','),
    );
    return [header, ...lines].join('\n');
  }
}

@ApiTags('Check-in')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('checkin')
export class CheckinController {
  constructor(private readonly checkinService: CheckinService) {}

  @Get('assigned-conferences')
  assigned(@CurrentUser() user: AuthenticatedUser) {
    return this.checkinService.getAssignedConferences(user);
  }

  @Post('scan')
  scan(
    @CurrentUser() staff: AuthenticatedUser,
    @Body() body: { conferenceId: string; qrOrTicket: string; counterName?: string },
  ) {
    return this.checkinService.scanTicket(staff, body);
  }

  @Get('conference/:conferenceId/lookup')
  lookup(
    @CurrentUser() staff: AuthenticatedUser,
    @Param('conferenceId') conferenceId: string,
    @Query('q') q = '',
  ) {
    return this.checkinService.lookupAttendees(staff, conferenceId, q);
  }

  @Get('conference/:conferenceId/dashboard')
  dashboard(
    @CurrentUser() staff: AuthenticatedUser,
    @Param('conferenceId') conferenceId: string,
  ) {
    return this.checkinService.getDashboard(staff, conferenceId);
  }

  @Get('conference/:conferenceId/export')
  @Header('Content-Type', 'text/csv')
  exportCsv(
    @CurrentUser() staff: AuthenticatedUser,
    @Param('conferenceId') conferenceId: string,
  ) {
    return this.checkinService.exportCheckinsCsv(staff, conferenceId);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [CheckinController],
  providers: [CheckinService],
  exports: [CheckinService],
})
export class CheckinModule {}
