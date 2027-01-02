import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ChatSimpleService, Prisma } from '@prisma/client';
import { PrismaService, apiError } from '@app/shared';
import type {
  ChatSimpleServiceImportResult,
  ChatSimpleServiceResponse,
  ImportChatSimpleServicesDto,
  SaveChatSimpleServiceDto,
} from '@app/shared';
import { NO_LINKS, shopContext, simpleServiceFact } from './facts';

type ShopContext = ReturnType<typeof shopContext>;
// A whole list (up to the plan's 2,000 services, each with its fact) in one transaction
const IMPORT_TIMEOUT_MS = 180_000;

/**
 * A chat-only shop's own services with prices (docs/design/chatbot.md § 2, § 10). chat-service
 * owns them, so each edit replaces its fact in the same transaction, as the shop's questions
 * and answers do; a rebuild writes them again with the rest. A shop with `catalog` answers
 * from its real services: its list is kept but gets no facts.
 */
@Injectable()
export class ChatSimpleServices {
  private readonly logger = new Logger(ChatSimpleServices.name);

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
    const [count, max] = await Promise.all([
      this.prisma.chatSimpleService.count({ where: { tenantId } }),
      this.limit(tenantId),
    ]);
    if (count >= max) {
      throw new ConflictException(apiError('chatServiceLimit', { max }));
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
      if (count === 0)
        throw new NotFoundException(apiError('chatServiceNotFound'));
      const updated = await tx.chatSimpleService.findFirstOrThrow({
        where: { id, tenantId },
      });
      await this.writeFact(tx, updated);
      return updated;
    });
    return toResponse(row);
  }

  /**
   * A CSV file's services (docs/design/onboarding.md OB3): each row is the whole service,
   * matched by name; a match is updated, the rest added, nothing removed. All rows or none,
   * with their facts, in one transaction; a dry run writes nothing.
   */
  async import(
    tenantId: string,
    dto: ImportChatSimpleServicesDto,
  ): Promise<ChatSimpleServiceImportResult> {
    const twice = dto.rows
      .map((row) => nameKey(row.name))
      .filter((key, index, keys) => keys.indexOf(key) !== index);
    if (twice.length > 0) {
      const name = dto.rows.find((row) => nameKey(row.name) === twice[0])?.name;
      throw new BadRequestException(
        apiError('chatServiceTwiceInFile', { name: name ?? '' }),
      );
    }
    const [existing, max] = await Promise.all([
      this.prisma.chatSimpleService.findMany({ where: { tenantId } }),
      this.limit(tenantId),
    ]);
    const byName = new Map(existing.map((row) => [nameKey(row.name), row]));
    const plan = dto.rows.map((row) => {
      const data = importColumns(row);
      const match = byName.get(nameKey(row.name));
      const action = !match
        ? ('create' as const)
        : sameService(match, data)
          ? ('unchanged' as const)
          : ('update' as const);
      return { data, match, action };
    });
    const count = (action: string) =>
      plan.filter((item) => item.action === action).length;
    // The file becomes the list: the services it does not name go (only when asked)
    const named = new Set(dto.rows.map((row) => nameKey(row.name)));
    const removed = dto.removeMissing
      ? existing.filter((row) => !named.has(nameKey(row.name)))
      : [];
    const total = existing.length - removed.length + count('create');
    if (total > max) {
      throw new ConflictException(
        apiError('chatServiceLimitImport', {
          max,
          existing: existing.length,
          adding: count('create'),
        }),
      );
    }
    const result: ChatSimpleServiceImportResult = {
      dryRun: dto.dryRun,
      created: count('create'),
      updated: count('update'),
      unchanged: count('unchanged'),
      removed: removed.length,
      rows: [
        ...plan.map((item) => ({ name: item.data.name, action: item.action })),
        ...removed.map((row) => ({
          name: row.name,
          action: 'remove' as const,
        })),
      ],
    };
    if (dto.dryRun) return result;
    const removedIds = removed.map((row) => row.id);

    await this.prisma.$transaction(
      async (tx) => {
        if (removedIds.length > 0) {
          // Ids from this shop's own list, read above; their facts go with them
          await tx.chatSimpleService.deleteMany({
            where: { id: { in: removedIds }, tenantId },
          });
          await tx.chatKnowledge.deleteMany({
            where: {
              tenantId,
              sourceType: 'chat_service',
              sourceId: { in: removedIds },
            },
          });
        }
        const shop = await this.factShop(tx, tenantId);
        for (const { data, match, action } of plan) {
          if (action === 'unchanged') continue;
          const saved = match
            ? await this.updateImported(tx, tenantId, match.id, data)
            : await tx.chatSimpleService.create({
                data: { tenantId, ...data },
              });
          await this.replaceFact(tx, saved, shop);
        }
      },
      { timeout: IMPORT_TIMEOUT_MS },
    );
    this.logger.log({
      event: 'chat_services_imported',
      tenantId,
      created: result.created,
      updated: result.updated,
      unchanged: result.unchanged,
      removed: result.removed,
    });
    return result;
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatSimpleService.deleteMany({
        where: { id, tenantId },
      });
      if (count === 0)
        throw new NotFoundException(apiError('chatServiceNotFound'));
      await tx.chatKnowledge.deleteMany({
        where: { tenantId, sourceType: 'chat_service', sourceId: id },
      });
    });
    return { success: true };
  }

  /** An imported row over a service of this shop's own list (its id read above, scoped) */
  private async updateImported(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    data: ReturnType<typeof importColumns>,
  ): Promise<ChatSimpleService> {
    await tx.chatSimpleService.updateMany({ where: { id, tenantId }, data });
    return tx.chatSimpleService.findFirstOrThrow({ where: { id, tenantId } });
  }

  /** How many services the shop's plan lets it keep (Tenant.chatServices, billing-service's) */
  private async limit(tenantId: string): Promise<number> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { chatServices: true },
    });
    return tenant?.chatServices ?? 0;
  }

  /** Replaces the service's fact; none for a shop with `catalog` or without `chat` */
  private async writeFact(
    tx: Prisma.TransactionClient,
    service: ChatSimpleService,
  ): Promise<void> {
    await this.replaceFact(
      tx,
      service,
      await this.factShop(tx, service.tenantId),
    );
  }

  private async replaceFact(
    tx: Prisma.TransactionClient,
    service: ChatSimpleService,
    shop: ShopContext | null,
  ): Promise<void> {
    const { tenantId } = service;
    await tx.chatKnowledge.deleteMany({
      where: { tenantId, sourceType: 'chat_service', sourceId: service.id },
    });
    if (!shop) return;
    await tx.chatKnowledge.create({
      data: { ...simpleServiceFact(service, shop), tenantId },
    });
  }

  /** The shop as its facts name it; null when its services get no facts */
  private async factShop(
    tx: Prisma.TransactionClient,
    tenantId: string,
  ): Promise<ShopContext | null> {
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
    if (!hasSimpleServices(tenant?.features ?? [])) return null;
    return shopContext(tenantId, tenant?.businessProfile ?? null, NO_LINKS);
  }
}

/** Whether the bot answers from the shop's own list: `chat` without the full catalog */
export const hasSimpleServices = (features: readonly string[]) =>
  features.includes('chat') && !features.includes('catalog');

// null clears a nullable column; an absent priceIsFrom keeps it
const columns = (dto: SaveChatSimpleServiceDto) => ({
  name: dto.name,
  category: dto.category || null,
  price: dto.price ?? null,
  ...(dto.priceIsFrom !== undefined && { priceIsFrom: dto.priceIsFrom }),
  priceTo: dto.priceTo ?? null,
  duration: dto.duration || null,
  description: dto.description || null,
  link: dto.link ?? null,
  bookingLink: dto.bookingLink ?? null,
});

/** Names match whatever their case and spacing */
const nameKey = (name: string) =>
  name.trim().replace(/\s+/g, ' ').toLowerCase();

// An imported row is the whole service: an empty cell clears its field
const importColumns = (dto: SaveChatSimpleServiceDto) => ({
  ...columns(dto),
  priceIsFrom: dto.priceIsFrom ?? false,
});

function sameService(
  row: ChatSimpleService,
  data: ReturnType<typeof importColumns>,
): boolean {
  return (
    row.name === data.name &&
    row.category === data.category &&
    (row.price == null ? null : Number(row.price)) === data.price &&
    row.priceIsFrom === data.priceIsFrom &&
    (row.priceTo == null ? null : Number(row.priceTo)) === data.priceTo &&
    row.duration === data.duration &&
    row.description === data.description &&
    row.link === data.link &&
    row.bookingLink === data.bookingLink
  );
}

function toResponse(row: ChatSimpleService): ChatSimpleServiceResponse {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: row.price == null ? null : Number(row.price),
    priceIsFrom: row.priceIsFrom,
    priceTo: row.priceTo == null ? null : Number(row.priceTo),
    duration: row.duration,
    description: row.description,
    link: row.link,
    bookingLink: row.bookingLink,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
