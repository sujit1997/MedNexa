import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import * as crypto from 'node:crypto';
import { AuthenticatedUser, CurrentUser } from '../common/auth.decorators';
import { JwtAuthGuard } from '../common/auth.guards';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('webhook')
  handleWebhook(
    @Body()
    body: {
      provider?: string;
      eventId: string;
      eventType: 'payment.captured' | 'payment.pending' | 'payment.failed';
      providerOrderId: string;
      providerPaymentId?: string;
      failureReason?: string;
    },
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    return this.paymentsService.processWebhook({
      provider: body.provider || 'MOCK_RAZORPAY',
      eventId: body.eventId,
      eventType: body.eventType,
      providerOrderId: body.providerOrderId,
      providerPaymentId: body.providerPaymentId,
      failureReason: body.failureReason,
      rawSignature: signature,
    });
  }

  /**
   * Convenient simulated gateway callback for local testing/UAT of Workflow B
   * (Success, Pending, Failure, and Duplicate webhook test).
   */
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('simulate')
  simulateGatewayResult(
    @Body()
    body: {
      providerOrderId: string;
      outcome: 'SUCCESS' | 'PENDING' | 'FAILED';
      eventId?: string;
    },
  ) {
    const eventTypeMap = {
      SUCCESS: 'payment.captured',
      PENDING: 'payment.pending',
      FAILED: 'payment.failed',
    } as const;

    return this.paymentsService.processWebhook({
      provider: 'MOCK_RAZORPAY',
      eventId: body.eventId || `evt_sim_${crypto.randomBytes(6).toString('hex')}`,
      eventType: eventTypeMap[body.outcome],
      providerOrderId: body.providerOrderId,
    });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post('orders/:registrationId/retry')
  retryOrder(@CurrentUser() user: AuthenticatedUser, @Param('registrationId') registrationId: string) {
    return this.paymentsService.retryPaymentOrder(user, registrationId);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Patch('refunds/:refundId/review')
  reviewRefund(
    @CurrentUser() user: AuthenticatedUser,
    @Param('refundId') refundId: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED'; reviewNotes?: string },
  ) {
    return this.paymentsService.reviewRefundRequest(user, refundId, body.decision, body.reviewNotes);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('conference/:conferenceId/reconciliation')
  reconciliation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('conferenceId') conferenceId: string,
  ) {
    return this.paymentsService.getConferenceReconciliation(user, conferenceId);
  }
}
