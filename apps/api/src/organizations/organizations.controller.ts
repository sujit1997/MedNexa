import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlatformRole } from '@prisma/client';
import { createOrganizationSchema } from '@mednexa/shared';
import { AuthenticatedUser, CurrentUser, Roles } from '../common/auth.decorators';
import { JwtAuthGuard, RolesGuard } from '../common/auth.guards';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createOrganizationSchema)) body: any,
  ) {
    return this.organizationsService.createOrganization(user, body);
  }

  @Get('mine')
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.organizationsService.getMyOrganizations(user.userId);
  }

  @Post(':id/documents')
  addDocument(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') organizationId: string,
    @Body() body: { docType: string; fileName: string; fileUrl: string },
  ) {
    return this.organizationsService.addDocument(user, organizationId, body);
  }

  @Roles(PlatformRole.SUPER_ADMIN)
  @Patch(':id/review')
  reviewOrganization(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') organizationId: string,
    @Body()
    body: {
      decision: 'VERIFIED' | 'CORRECTION_REQUESTED' | 'REJECTED' | 'SUSPENDED';
      reason?: string;
    },
  ) {
    return this.organizationsService.reviewOrganization(
      admin,
      organizationId,
      body.decision,
      body.reason,
    );
  }
}
