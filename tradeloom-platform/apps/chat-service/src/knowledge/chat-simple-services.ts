import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ChatSimpleService, Prisma } from '@prisma/client';
import { MAX_CHAT_SIMPLE_SERVICES, PrismaService } from '@app/shared';
import type {
  ChatSimpleServiceResponse,
  SaveChatSimpleServiceDto,
} from '@app/shared';
import { NO_LINKS, shopContext, simpleServiceFact } from './facts';

/**
 * A chat-only shop's own services with prices (docs/design/chatbot.md § 2, § 10). chat-service
 * owns them, so each edit replaces its fact in the same transaction, as the shop's questions
 * and answers do; a rebuild writes them again with the rest. A shop with `catalog` answers
 * from its real services: its list is kept but gets no facts.
 */
@Injectable()
export class ChatSimpleServices {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string): Promise<ChatSimpleServiceResponse[]> {
    const rows = await this.prisma.chatSimpleService.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toResponse);
  }

  async create(
    tenantId: string,
    dto: SaveChatSimpleServiceDto,
  ): Promise<ChatSimpleServiceResponse> {
    const count = await this.prisma.chatSimpleService.count({
      where: { tenantId },
    });
    if (count >= MAX_CHAT_SIMPLE_SERVICES) {
      throw new ConflictException(
        `At most ${MAX_CHAT_SIMPLE_SERVICES} services: remove one first`,
      );
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.chatSimpleService.create({
        data: { tenantId, ...columns(dto) },
      });
      await this.writeFact(tx, created);
      return created;
    });
    return toResponse(row);
  }

  async update(
    tenantId: string,
    id: string,
    dto: SaveChatSimpleServiceDto,
  ): Promise<ChatSimpleServiceResponse> {
    const row = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatSimpleService.updateMany({
        where: { id, tenantId },
        data: columns(dto),
      });
      if (count === 0) throw new NotFoundException('Service not found');
      const updated = await tx.chatSimpleService.findFirstOrThrow({
        where: { id, tenantId },
      });
      await this.writeFact(tx, updated);
      return updated;
    });
    return toResponse(row);
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatSimpleService.deleteMany({
        where: { id, tenantId },
      });
      if (count === 0) throw new NotFoundException('Service not found');
      await tx.chatKnowledge.deleteMany({
        where: { tenantId, sourceType: 'chat_service', sourceId: id },
      });
    });
    return { success: true };
  }

  /** Replaces the service's fact; none for a shop with `catalog` or without `chat` */
  private async writeFact(
    tx: Prisma.TransactionClient,
    service: ChatSimpleService,
  ): Promise<void> {
    const { tenantId } = service;
    await tx.chatKnowledge.deleteMany({
      where: { tenantId, sourceType: 'chat_service', sourceId: service.id },
    });
    const tenant = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: {
        features: true,
        businessProfile: {
          select: {
            name: true,
            website: true,
            email: true,
            phone: true,
            bookingUrl: true,
            locale: true,
            currency: true,
          },
        },
      },
    });
    if (!hasSimpleServices(tenant?.features ?? [])) return;
    const shop = shopContext(
      tenantId,
      tenant?.businessProfile ?? null,
      NO_LINKS,
    );
    await tx.chatKnowledge.create({
      data: { ...simpleServiceFact(service, shop), tenantId },
    });
  }
}

/** Whether the bot answers from the shop's own list: `chat` without the full catalog */
export const hasSimpleServices = (features: readonly string[]) =>
  features.includes('chat') && !features.includes('catalog');

// null clears a nullable column; an absent priceIsFrom keeps it
const columns = (dto: SaveChatSimpleServiceDto) => ({
  name: dto.name,
  price: dto.price ?? null,
  ...(dto.priceIsFrom !== undefined && { priceIsFrom: dto.priceIsFrom }),
  duration: dto.duration || null,
  description: dto.description || null,
  link: dto.link ?? null,
});

function toResponse(row: ChatSimpleService): ChatSimpleServiceResponse {
  return {
    id: row.id,
    name: row.name,
    price: row.price == null ? null : Number(row.price),
    priceIsFrom: row.priceIsFrom,
    duration: row.duration,
    description: row.description,
    link: row.link,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
