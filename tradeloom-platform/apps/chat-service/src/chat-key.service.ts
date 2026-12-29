import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  CHAT_KEY_PREFIX,
  MAX_ACTIVE_CHAT_KEYS,
  PrismaService,
  apiError,
} from '@app/shared';
import type { ChatKeyResponse } from '@app/shared';
import type { ChatKey } from '@prisma/client';

/**
 * The shop's public chat keys (docs/design/chatbot.md § 5). A key is in every page of
 * the shop's website, so it is stored as it is (no hash) and only names the shop; it
 * grants nothing else. Replacing one: make a new key, change the snippet, revoke the old.
 */
@Injectable()
export class ChatKeyService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string): Promise<ChatKeyResponse[]> {
    const rows = await this.prisma.chatKey.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return rows.map(toResponse);
  }

  async create(tenantId: string): Promise<ChatKeyResponse> {
    const active = await this.prisma.chatKey.count({
      where: { tenantId, revokedAt: null },
    });
    if (active >= MAX_ACTIVE_CHAT_KEYS) {
      throw new ConflictException(
        apiError('chatKeyLimit', { max: MAX_ACTIVE_CHAT_KEYS }),
      );
    }
    const row = await this.prisma.chatKey.create({
      data: { tenantId, key: newChatKey() },
    });
    return toResponse(row);
  }

  /** Stops the key at once; revoking twice is fine */
  async revoke(tenantId: string, id: string): Promise<ChatKeyResponse> {
    await this.prisma.chatKey.updateMany({
      where: { id, tenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const row = await this.prisma.chatKey.findFirst({
      where: { id, tenantId },
    });
    if (!row) throw new NotFoundException(apiError('chatKeyNotFound'));
    return toResponse(row);
  }
}

/** tl_chat_ + 18 random bytes: unguessable, short enough for a snippet */
export function newChatKey(): string {
  return CHAT_KEY_PREFIX + randomBytes(18).toString('base64url');
}

function toResponse(row: ChatKey): ChatKeyResponse {
  return {
    id: row.id,
    key: row.key,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}
