import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EMAIL_KINDS,
  PrismaService,
  unknownPlaceholders,
  apiError,
} from '@app/shared';
import type {
  EmailKind,
  EmailPreview,
  EmailTemplate,
  SaveEmailTemplateDto,
} from '@app/shared';
import { ShopService } from './shop.service';
import {
  DEFAULT_TEXTS,
  PREVIEW_CONTENT,
  renderEmail,
} from './templates/render-email';
import type { EmailText } from './templates/text-format';

const templateSelect = {
  kind: true,
  subject: true,
  body: true,
  updatedAt: true,
} as const;

/**
 * Each shop's texts of its emails (Settings → Emails): its own where it saved one,
 * Tradeloom's default otherwise. The layout, the shop's name and the footer stay
 * Tradeloom's; a text may use only its kind's placeholders.
 */
@Injectable()
export class EmailTemplateService {
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly shops: ShopService,
    config: ConfigService,
  ) {
    this.appUrl = config.getOrThrow<string>('APP_URL').replace(/\/$/, '');
  }

  async list(tenantId: string): Promise<EmailTemplate[]> {
    const saved = await this.prisma.emailTemplate.findMany({
      where: { tenantId },
      select: templateSelect,
    });
    return EMAIL_KINDS.map((kind) => {
      const own = saved.find((template) => template.kind === kind);
      return own
        ? {
            ...own,
            kind,
            isDefault: false,
            updatedAt: own.updatedAt.toISOString(),
          }
        : this.defaultFor(kind);
    });
  }

  /** The text the worker sends a kind with */
  async textFor(tenantId: string, kind: EmailKind): Promise<EmailText> {
    const own = await this.prisma.emailTemplate.findUnique({
      where: { tenantId_kind: { tenantId, kind } },
      select: { subject: true, body: true },
    });
    return own ?? DEFAULT_TEXTS[kind];
  }

  async save(
    tenantId: string,
    kind: EmailKind,
    dto: SaveEmailTemplateDto,
  ): Promise<EmailTemplate> {
    this.assertKnownPlaceholders(kind, dto);
    const saved = await this.prisma.emailTemplate.upsert({
      where: { tenantId_kind: { tenantId, kind } },
      create: { tenantId, kind, ...dto },
      update: dto,
      select: templateSelect,
    });
    return {
      ...saved,
      kind,
      isDefault: false,
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  /** "Reset to default": the shop's text goes, Tradeloom's is used again */
  async reset(tenantId: string, kind: EmailKind): Promise<EmailTemplate> {
    await this.prisma.emailTemplate.deleteMany({ where: { tenantId, kind } });
    return this.defaultFor(kind);
  }

  /** A text as it would be sent, with example data and the shop's own details */
  async preview(
    tenantId: string,
    kind: EmailKind,
    dto: SaveEmailTemplateDto,
  ): Promise<EmailPreview> {
    this.assertKnownPlaceholders(kind, dto);
    const shop = await this.shops.load(tenantId);
    return renderEmail(PREVIEW_CONTENT[kind], dto, shop, this.appUrl);
  }

  private defaultFor(kind: EmailKind): EmailTemplate {
    return { kind, ...DEFAULT_TEXTS[kind], isDefault: true, updatedAt: null };
  }

  private assertKnownPlaceholders(kind: EmailKind, text: EmailText) {
    const unknown = unknownPlaceholders(kind, `${text.subject}\n${text.body}`);
    if (unknown.length > 0) {
      throw new BadRequestException(
        apiError('unknownPlaceholders', {
          names: unknown.map((name) => `{${name}}`).join(', '),
        }),
      );
    }
  }
}
