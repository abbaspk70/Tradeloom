import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type { ChatSettingsResponse } from '@app/shared';
import { ChatSettingsService } from '../chat-settings.service';

export type WidgetShop = {
  tenantId: string;
  settings: ChatSettingsResponse;
  /** The shop's plan ended (billing.md § 5): the chat takes contact requests, never answers */
  contactOnly: boolean;
};

/** One answer for every reason a key does not work: a visitor learns nothing about the shop */
const NOT_AVAILABLE = 'This chat is not available';

/**
 * Which shop a widget request is for (docs/design/chatbot.md § 5): the key names it, and
 * it must be working (not revoked), the shop approved and active with `chat` in its plan
 * (or, its plan ended, the chat's contact form: `chatContactOnly`),
 * its chat switched on, and the request's Origin one of its allowed websites.
 */
@Injectable()
export class WidgetAccessService {
  private readonly logger = new Logger(WidgetAccessService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: ChatSettingsService,
  ) {}

  async resolve(key: string, origin: string | null): Promise<WidgetShop> {
    const found = await this.prisma.chatKey.findFirst({
      where: { key, revokedAt: null },
      select: {
        tenantId: true,
        tenant: {
          select: {
            isActive: true,
            approval: true,
            features: true,
            chatContactOnly: true,
          },
        },
      },
    });
    const tenant = found?.tenant;
    if (
      !found ||
      !tenant?.isActive ||
      tenant.approval !== 'approved' ||
      (!tenant.features.includes('chat') && !tenant.chatContactOnly)
    ) {
      throw new NotFoundException(NOT_AVAILABLE);
    }
    const settings = await this.settings.get(found.tenantId);
    if (!settings.enabled) throw new NotFoundException(NOT_AVAILABLE);
    if (!origin || !settings.allowedOrigins.includes(origin.toLowerCase())) {
      this.logger.log({
        event: 'chat_widget_origin_refused',
        tenantId: found.tenantId,
        origin,
      });
      throw new ForbiddenException('This website may not use this chat');
    }
    return {
      tenantId: found.tenantId,
      settings,
      contactOnly: !tenant.features.includes('chat'),
    };
  }
}
