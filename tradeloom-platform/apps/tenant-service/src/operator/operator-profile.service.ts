import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { OperatorProfile, SaveOperatorProfileDto } from '@app/shared';
import type { Prisma } from '@prisma/client';

// Tradeloom's own company details (docs/design/dashboard-redesign.md → Product values):
// one row, seeded empty by its migration, saved from the owner area and read by anyone
// (GET /company): the signup page, the website and Tradeloom's own email footers.
const PROFILE_ID = 1;

const profileSelect = {
  legalName: true,
  orgNumber: true,
  vatNumber: true,
  address: true,
  supportEmail: true,
  websiteUrl: true,
  termsUrl: true,
  privacyUrl: true,
  dpaUrl: true,
} satisfies Prisma.OperatorProfileSelect;

@Injectable()
export class OperatorProfileService {
  private readonly logger = new Logger(OperatorProfileService.name);

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<OperatorProfile> {
    return this.prisma.operatorProfile.findUniqueOrThrow({
      where: { id: PROFILE_ID },
      select: profileSelect,
    });
  }

  /** Saves every field; one left out or null is cleared */
  async save(dto: SaveOperatorProfileDto): Promise<OperatorProfile> {
    const data: OperatorProfile = {
      legalName: dto.legalName ?? null,
      orgNumber: dto.orgNumber ?? null,
      vatNumber: dto.vatNumber ?? null,
      address: dto.address ?? null,
      supportEmail: dto.supportEmail ?? null,
      websiteUrl: dto.websiteUrl ?? null,
      termsUrl: dto.termsUrl ?? null,
      privacyUrl: dto.privacyUrl ?? null,
      dpaUrl: dto.dpaUrl ?? null,
    };
    const saved = await this.prisma.operatorProfile.upsert({
      where: { id: PROFILE_ID },
      create: { id: PROFILE_ID, ...data },
      update: data,
      select: profileSelect,
    });
    this.logger.log({ event: 'operator_profile_saved' });
    return saved;
  }
}
