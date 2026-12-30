import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  ChatConversationDays,
  ChatLanguage,
  ChatLookDto,
  ChatSettingsResponse,
  ChatLauncherIcon,
  ChatWidgetPosition,
  SaveChatSettingsDto,
} from '@app/shared';
import type { ChatSettings } from '@prisma/client';
import { ChatIndexWorker } from './knowledge/chat-index.worker';

/** What a shop has before its first save: switched off, nothing allowed */
export const DEFAULT_CHAT_SETTINGS: ChatSettingsResponse = {
  enabled: false,
  botName: 'Assistant',
  greeting: 'Hi! How can I help you?',
  tone: '',
  language: 'en',
  allowedOrigins: [],
  handOffEmail: null,
  visitorCopy: false,
  weeklySummary: true,
  privacyUrl: null,
  color: '#2563eb',
  subtitle: '',
  logoUrl: null,
  position: 'right',
  sideMargin: 20,
  bottomMargin: 20,
  launcherLabel: '',
  launcherIcon: 'robot',
  suggestions: [],
  teaserDelay: 0,
  hiddenPaths: [],
  conversationDays: 90,
  serviceLink: null,
  tradeInLink: null,
  productPlatform: null,
  productStore: null,
};

/** The shop's chat settings (docs/design/chatbot.md § 5): one row per shop */
@Injectable()
export class ChatSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly indexWorker: ChatIndexWorker,
  ) {}

  async get(tenantId: string): Promise<ChatSettingsResponse> {
    const row = await this.prisma.chatSettings.findUnique({
      where: { tenantId },
    });
    return row ? toResponse(row) : DEFAULT_CHAT_SETTINGS;
  }

  async save(
    tenantId: string,
    dto: SaveChatSettingsDto,
  ): Promise<ChatSettingsResponse> {
    const { productPlatform, productStore, ...rest } = dto;
    const data = {
      ...rest,
      handOffEmail: dto.handOffEmail ?? null,
      privacyUrl: dto.privacyUrl ?? null,
      serviceLink: dto.serviceLink ?? null,
      // Absent keeps the saved one (a client from before the setting); null clears it
      tradeInLink: dto.tradeInLink === undefined ? undefined : dto.tradeInLink,
      // Absent keeps both (a client from before product questions); off clears the store
      ...(productPlatform !== undefined && {
        productPlatform,
        productStore: productPlatform ? (productStore ?? null) : null,
      }),
    };
    const before = await this.prisma.chatSettings.findUnique({
      where: { tenantId },
      select: { enabled: true, serviceLink: true, tradeInLink: true },
    });
    const row = await this.prisma.chatSettings.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    // Switched on: the copy may be old (notes are skipped while a shop lacks `chat`).
    // A new service or trade-in page link is in every service's or trade-in fact, also
    // while the chat is off (the copy is kept for a shop with `chat` either way).
    const switchedOn = row.enabled && !before?.enabled;
    const linkChanged =
      (before?.serviceLink ?? null) !== row.serviceLink ||
      (before?.tradeInLink ?? null) !== (row.tradeInLink ?? null);
    if (switchedOn || linkChanged) {
      await this.indexWorker.requestRebuild(tenantId);
    }
    return toResponse(row);
  }

  /** The widget's look (Chat → Look): only these columns, so the Settings tab's stay */
  async saveLook(
    tenantId: string,
    dto: ChatLookDto,
  ): Promise<ChatSettingsResponse> {
    const data = { ...dto, logoUrl: dto.logoUrl ?? null };
    const row = await this.prisma.chatSettings.upsert({
      where: { tenantId },
      create: { tenantId, ...data },
      update: data,
    });
    return toResponse(row);
  }
}

function toResponse(row: ChatSettings): ChatSettingsResponse {
  return {
    enabled: row.enabled,
    botName: row.botName,
    greeting: row.greeting,
    tone: row.tone,
    // Stored as text; only CHAT_LANGUAGES are ever written
    language: row.language as ChatLanguage,
    allowedOrigins: row.allowedOrigins,
    handOffEmail: row.handOffEmail,
    visitorCopy: row.visitorCopy,
    weeklySummary: row.weeklySummary,
    privacyUrl: row.privacyUrl,
    color: row.color,
    subtitle: row.subtitle,
    logoUrl: row.logoUrl,
    // Only CHAT_WIDGET_POSITIONS are ever written
    position: row.position as ChatWidgetPosition,
    sideMargin: row.sideMargin,
    bottomMargin: row.bottomMargin,
    launcherLabel: row.launcherLabel,
    // Only CHAT_LAUNCHER_ICONS are ever written
    launcherIcon: row.launcherIcon as ChatLauncherIcon,
    suggestions: row.suggestions,
    teaserDelay: row.teaserDelay,
    hiddenPaths: row.hiddenPaths,
    // Only CHAT_CONVERSATION_DAYS are ever written
    conversationDays: row.conversationDays as ChatConversationDays,
    serviceLink: row.serviceLink,
    tradeInLink: row.tradeInLink,
    productPlatform: row.productPlatform,
    productStore: row.productStore,
  };
}
