import { Injectable, Logger } from '@nestjs/common';
import { EmailOutbox, PrismaService, uiLanguageOf } from '@app/shared';
import type { EmailData, EmailJob } from '@app/shared';
import { UserRole } from '@prisma/client';

type BillingEmailKind =
  | 'billing_trial_ending'
  | 'billing_payment_failed'
  | 'billing_access_ended'
  | 'billing_pack_bought'
  | 'billing_price_change';

/**
 * Tradeloom's billing emails to a shop's admins (docs/design/billing.md § 6): queued on
 * the email queue after the write that decided them committed; notification-service sends
 * them. The admins are read, never written (auth-service's table, within the shop).
 */
@Injectable()
export class BillingEmailsService {
  private readonly logger = new Logger(BillingEmailsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: EmailOutbox,
  ) {}

  async toAdmins<K extends BillingEmailKind>(
    tenantId: string,
    kind: K,
    data: Omit<EmailData[K], 'shopName'>,
  ): Promise<void> {
    const [tenant, admins] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { name: true },
      }),
      this.prisma.user.findMany({
        where: { tenantId, role: UserRole.TENANT_ADMIN, isActive: true },
        select: { email: true, language: true },
      }),
    ]);
    if (admins.length === 0) {
      this.logger.warn({ event: 'billing_email_no_admin', tenantId, kind });
      return;
    }
    for (const admin of admins) {
      // The signature ties `kind` to its data; TypeScript cannot follow a generic kind through the EmailJob union
      const job = {
        tenantId,
        kind,
        to: admin.email,
        // Each admin's language, else the shop's (docs/design/languages.md, step 3)
        language: uiLanguageOf(admin.language),
        data: { ...data, shopName: tenant.name },
        ref: { resourceType: 'subscription', resourceId: tenantId },
      } as unknown as EmailJob;
      await this.outbox.queue(job);
    }
    this.logger.log({
      event: 'billing_email_queued',
      tenantId,
      kind,
      admins: admins.length,
    });
  }
}
