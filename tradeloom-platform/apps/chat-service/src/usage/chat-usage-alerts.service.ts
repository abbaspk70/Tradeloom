import { Injectable, Logger } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  EmailOutbox,
  PrismaService,
  getErrorMessage,
  getErrorStack,
  uiLanguageOf,
} from '@app/shared';
import { monthMessages, usageMonth } from './chat-month';

// The shares of the month's allowance its admins hear about, highest first
const ALERT_LEVELS = [100, 80] as const;
type AlertLevel = (typeof ALERT_LEVELS)[number];

/** The highest level the month's messages reached, or null below 80 % */
export function alertLevel(
  messages: number,
  allowance: number,
): AlertLevel | null {
  return (
    ALERT_LEVELS.find((level) => messages * 100 >= allowance * level) ?? null
  );
}

/**
 * The emails to the shop's admins when its chat has used 80 % and 100 % of the month's
 * messages (docs/design/chatbot.md § 6). Each level is sent once a month: the month's
 * row is claimed with a conditional update first, so two answers at once send one email.
 * Called after the answer committed; a failure is logged and never fails the answer.
 */
@Injectable()
export class ChatUsageAlerts {
  private readonly logger = new Logger(ChatUsageAlerts.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: EmailOutbox,
  ) {}

  async check(
    tenantId: string,
    shopName: string,
    allowance: number,
  ): Promise<void> {
    try {
      const month = usageMonth();
      const messages = await monthMessages(this.prisma, tenantId, month);
      const level = alertLevel(messages, allowance);
      if (
        level === null ||
        !(await this.claim(tenantId, month, level, allowance))
      ) {
        return;
      }
      await this.emailAdmins(tenantId, {
        shopName,
        percent: level,
        messages,
        allowance,
        month,
      });
    } catch (error: unknown) {
      this.logger.error(
        {
          event: 'chat_usage_alert_failed',
          tenantId,
          error: getErrorMessage(error),
        },
        getErrorStack(error),
      );
    }
  }

  /**
   * True for the one caller that raised the month's level to `level`. Extra messages
   * bought later raise the allowance, which re-arms the emails for the new one.
   */
  private async claim(
    tenantId: string,
    month: string,
    level: AlertLevel,
    allowance: number,
  ): Promise<boolean> {
    await this.prisma.chatMonth.upsert({
      where: { tenantId_month: { tenantId, month } },
      create: { tenantId, month },
      update: {},
    });
    const { count } = await this.prisma.chatMonth.updateMany({
      where: {
        tenantId,
        month,
        OR: [
          { alertedPercent: { lt: level } },
          { alertedAllowance: { lt: allowance } },
        ],
      },
      data: { alertedPercent: level, alertedAllowance: allowance },
    });
    return count === 1;
  }

  private async emailAdmins(
    tenantId: string,
    data: {
      shopName: string;
      percent: AlertLevel;
      messages: number;
      allowance: number;
      month: string;
    },
  ): Promise<void> {
    // Read-only: the shop's admins (auth-service's table), within the shop
    const admins = await this.prisma.user.findMany({
      where: { tenantId, role: UserRole.TENANT_ADMIN, isActive: true },
      select: { email: true, language: true },
    });
    if (admins.length === 0) {
      this.logger.warn({ event: 'chat_usage_alert_no_admin', tenantId });
      return;
    }
    for (const admin of admins) {
      await this.outbox.queue({
        tenantId,
        kind: 'chat_usage_alert',
        to: admin.email,
        // Each admin's language, else the shop's (docs/design/languages.md, step 3)
        language: uiLanguageOf(admin.language),
        data,
        ref: { resourceType: 'chat_month', resourceId: data.month },
      });
    }
    this.logger.log({
      event: 'chat_usage_alert',
      tenantId,
      percent: data.percent,
      admins: admins.length,
    });
  }
}
