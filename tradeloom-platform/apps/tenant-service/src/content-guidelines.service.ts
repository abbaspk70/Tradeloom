import { Injectable, Logger } from '@nestjs/common';
import { DEFAULT_CONTENT_GUIDELINES, PrismaService } from '@app/shared';
import type { ContentGuidelines, SaveContentGuidelinesDto } from '@app/shared';

/**
 * The shop's content guidelines: its rules for content work in its own words, read
 * by the content agent before every task (docs/design/content-agent.md, design 3a).
 */
@Injectable()
export class ContentGuidelinesService {
  private readonly logger = new Logger(ContentGuidelinesService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** The defaults (updatedAt null) until the shop saves its own. */
  async find(tenantId: string): Promise<ContentGuidelines> {
    const row = await this.prisma.contentGuidelines.findUnique({
      where: { tenantId },
    });
    if (!row) return { ...DEFAULT_CONTENT_GUIDELINES, updatedAt: null };
    return toGuidelines(row);
  }

  async save(
    tenantId: string,
    dto: SaveContentGuidelinesDto,
  ): Promise<ContentGuidelines> {
    const row = await this.prisma.contentGuidelines.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: dto,
    });
    this.logger.log({
      event: 'content_guidelines_saved',
      tenantId,
      length: dto.text.length,
    });
    return toGuidelines(row);
  }
}

function toGuidelines(row: {
  text: string;
  seoTitleMax: number;
  seoDescriptionMax: number;
  updatedAt: Date;
}): ContentGuidelines {
  return {
    text: row.text,
    seoTitleMax: row.seoTitleMax,
    seoDescriptionMax: row.seoDescriptionMax,
    updatedAt: row.updatedAt.toISOString(),
  };
}
