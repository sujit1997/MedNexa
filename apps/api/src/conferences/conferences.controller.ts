import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConferenceMode, PlatformRole } from '@prisma/client';
import { createConferenceSchema, createTicketCategorySchema } from '@mednexa/shared';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/auth.guards';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ConferencesService } from './conferences.service';

@ApiTags('Conferences')
@Controller('conferences')
export class ConferencesController {
  constructor(private readonly conferencesService: ConferencesService) {}

  @Get()
  listPublic(
    @Query('q') q?: string,
    @Query('specialty') specialty?: string,
    @Query('city') city?: string,
    @Query('state') state?: string,
    @Query('mode') mode?: ConferenceMode,
    @Query('openOnly') openOnly?: string,
    @Query('featured') featured?: string,
  ) {
    return this.conferencesService.listPublic({
      q,
      specialty,
      city,
      state,
      mode,
      openOnly: openOnly === 'true',
      featured: featured === 'true',
    });
  }

  @Get('sitemap')
  getSitemap() {
    return this.conferencesService.getSitemapEntries();
  }

  @Get('slug/:slug')
  getBySlug(@Param('slug') slug: string) {
    return this.conferencesService.getPublicBySlug(slug);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('organizer/list')
  listOrganizerConferences(
    @CurrentUser() user: AuthenticatedUser,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.conferencesService.listOrganizerConferences(user, organizationId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post('organization/:organizationId')
  createConference(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(createConferenceSchema)) body: any,
  ) {
    return this.conferencesService.createConference(user, organizationId, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(':id/tickets')
  addTicketCategory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') conferenceId: string,
    @Body(new ZodValidationPipe(createTicketCategorySchema)) body: any,
  ) {
    return this.conferencesService.addTicketCategory(user, conferenceId, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(':id/coupons')
  addCoupon(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') conferenceId: string,
    @Body() body: any,
  ) {
    return this.conferencesService.addCoupon(user, conferenceId, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(':id/agenda')
  addAgenda(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') conferenceId: string,
    @Body() body: any,
  ) {
    return this.conferencesService.addAgendaItem(user, conferenceId, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(':id/speakers')
  addSpeaker(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') conferenceId: string,
    @Body() body: any,
  ) {
    return this.conferencesService.addSpeaker(user, conferenceId, body);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(':id/submit')
  submitForApproval(@CurrentUser() user: AuthenticatedUser, @Param('id') conferenceId: string) {
    return this.conferencesService.submitForApproval(user, conferenceId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(PlatformRole.SUPER_ADMIN)
  @Patch(':id/review')
  reviewConference(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') conferenceId: string,
    @Body() body: { decision: 'APPROVED' | 'CORRECTION_REQUESTED'; notes?: string },
  ) {
    return this.conferencesService.reviewConference(admin, conferenceId, body.decision, body.notes);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(':id/publish')
  publishConference(@CurrentUser() user: AuthenticatedUser, @Param('id') conferenceId: string) {
    return this.conferencesService.publishConference(user, conferenceId);
  }
}
