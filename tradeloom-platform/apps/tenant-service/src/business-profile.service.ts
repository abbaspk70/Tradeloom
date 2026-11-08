import { Injectable } from '@nestjs/common';
import { EventBusService, PrismaService } from '@app/shared';
import type { SaveBusinessProfileDto } from '@app/shared';
import type { BusinessProfile } from '@prisma/client';

/** The shop's business profile: one per tenant, created on the first save. */
@Injectable()
export class BusinessProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  find(tenantId: string): Promise<BusinessProfile | null> {
    return this.prisma.businessProfile.findUnique({ where: { tenantId } });
  }

  // The whole profile: a field left out is cleared, like the form sends it. Repairs
  // and pages showing a changed value are re-synced (LOOKUP_RULES.businessProfile).
  async save(
    tenantId: string,
    dto: SaveBusinessProfileDto,
  ): Promise<BusinessProfile> {
    const data = {
      name: dto.name,
      website: dto.website ?? null,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      bookingUrl: dto.bookingUrl ?? null,
      locale: dto.locale,
      currency: dto.currency,
    };
    const before = await this.find(tenantId);
    const saved = await this.prisma.businessProfile.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    // A first save changes every column: until now the tenant sent no business
    await this.eventBus.publishLookupChange(
      tenantId,
      'businessProfile',
      before ?? { id: saved.id },
      saved,
    );
    return saved;
  }
}
