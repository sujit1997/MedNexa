import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { NotificationChannel, NotificationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async sendNotification(params: {
    userId?: string;
    recipient: string;
    channel: NotificationChannel;
    template: string;
    subject?: string;
    body: string;
    metadata?: Record<string, unknown>;
  }) {
    // In MVP development mode, persist notification audit record and log dispatch.
    this.logger.log(`[${params.channel}] -> ${params.recipient} (${params.template}): ${params.subject ?? ''}`);
    return this.prisma.notificationLog.create({
      data: {
        userId: params.userId,
        recipient: params.recipient,
        channel: params.channel,
        template: params.template,
        subject: params.subject,
        body: params.body,
        status: NotificationStatus.SENT,
        metadata: params.metadata as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async listForUser(userId: string) {
    return this.prisma.notificationLog.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}

@Global()
@Module({
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
