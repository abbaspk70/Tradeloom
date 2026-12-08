import { Injectable } from '@nestjs/common';
import {
  DEFAULT_CURRENCY,
  PrismaService,
  profileLocale,
  type Locale,
} from '@app/shared';

/** The shop an email is sent for: sender name, Reply-To, footer, language and currency */
export interface Shop {
  name: string;
  email: string | null;
  website: string | null;
  phone: string | null;
  locale: Locale;
  currency: string;
}

/**
 * Reads the tenant's business profile (tenant-service's table), never writes it: the
 * one read across domains this service has (docs/design/emails.md, its boundary).
 */
@Injectable()
export class ShopService {
  constructor(private readonly prisma: PrismaService) {}

  async load(tenantId: string): Promise<Shop> {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: {
        name: true,
        email: true,
        website: true,
        phone: true,
        locale: true,
        currency: true,
      },
    });
    if (profile) {
      return { ...profile, locale: profileLocale(profile) };
    }
    // No profile saved yet: the tenant's name, no contacts
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { name: true },
    });
    return {
      name: tenant.name,
      email: null,
      website: null,
      phone: null,
      locale: profileLocale(null),
      currency: DEFAULT_CURRENCY,
    };
  }
}
