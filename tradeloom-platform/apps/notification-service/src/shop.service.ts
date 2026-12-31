import { Injectable } from '@nestjs/common';
import {
  DEFAULT_CURRENCY,
  PrismaService,
  profileLocale,
  type Locale,
} from '@app/shared';

/** The shop an email is sent for: sender name, Reply-To, footer, language and currency */
/** Tradeloom's own contacts, from its company details (owner area) */
export interface OperatorContacts {
  website: string | null;
  email: string | null;
}

export interface Shop {
  name: string;
  email: string | null;
  website: string | null;
  phone: string | null;
  locale: Locale;
  currency: string;
  /** Where a device is collected: the first active location, one line each; null without one */
  address: string | null;
}

/**
 * Reads the tenant's business profile and locations, and Tradeloom's own company details
 * for its own emails (tenant-service's tables), never writes them: the reads across
 * domains this service has (docs/design/emails.md, its boundary).
 */
@Injectable()
export class ShopService {
  constructor(private readonly prisma: PrismaService) {}

  async load(tenantId: string): Promise<Shop> {
    const [shop, address] = await Promise.all([
      this.loadProfile(tenantId),
      this.loadAddress(tenantId),
    ]);
    return { ...shop, address };
  }

  /** Tradeloom's website and support address for its own emails' footer (null until set) */
  async operatorContacts(): Promise<OperatorContacts> {
    const profile = await this.prisma.operatorProfile.findUnique({
      where: { id: 1 },
      select: { websiteUrl: true, supportEmail: true },
    });
    return {
      website: profile?.websiteUrl ?? null,
      email: profile?.supportEmail ?? null,
    };
  }

  /** The business profile's language (Swedish without a profile) */
  async locale(tenantId: string): Promise<Locale> {
    const profile = await this.prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { locale: true },
    });
    return profileLocale(profile);
  }

  private async loadAddress(tenantId: string): Promise<string | null> {
    const location = await this.prisma.shopLocation.findFirst({
      where: { tenantId, isActive: true },
      orderBy: [{ position: 'desc' }, { id: 'asc' }],
      select: { name: true, street: true, postalCode: true, city: true },
    });
    if (!location) return null;
    return [
      location.name,
      location.street,
      `${location.postalCode} ${location.city}`,
    ].join('\n');
  }

  private async loadProfile(tenantId: string): Promise<Omit<Shop, 'address'>> {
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
