import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { createRegistrationSchema } from '@mednexa/shared';
import { AuthenticatedUser, CurrentUser } from '../common/auth.decorators';
import { JwtAuthGuard } from '../common/auth.guards';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RegistrationsService } from './registrations.service';

@ApiTags('Registrations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('registrations')
export class RegistrationsController {
  constructor(private readonly registrationsService: RegistrationsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createRegistrationSchema)) body: any,
  ) {
    return this.registrationsService.createRegistration(user, body);
  }

  @Post('waitlist')
  joinWaitlist(@CurrentUser() user: AuthenticatedUser, @Body() body: any) {
    return this.registrationsService.joinWaitlist(user, body);
  }

  @Get('mine')
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.registrationsService.getMyRegistrations(user.userId);
  }

  @Get('tickets/:ticketId/qr')
  getTicketQr(@CurrentUser() user: AuthenticatedUser, @Param('ticketId') ticketId: string) {
    return this.registrationsService.getTicketQrDataUrl(user, ticketId);
  }

  @Post(':id/refund-request')
  requestRefund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') registrationId: string,
    @Body() body: { reason: string },
  ) {
    return this.registrationsService.requestRefund(user, registrationId, body.reason || 'Requested by attendee');
  }

  @Get('conference/:conferenceId')
  listForConference(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conferenceId') conferenceId: string,
  ) {
    return this.registrationsService.listConferenceRegistrations(user, conferenceId);
  }

  @Get('conference/:conferenceId/export')
  @Header('Content-Type', 'text/csv')
  exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conferenceId') conferenceId: string,
  ) {
    return this.registrationsService.exportConferenceRegistrationsCsv(user, conferenceId);
  }
}
