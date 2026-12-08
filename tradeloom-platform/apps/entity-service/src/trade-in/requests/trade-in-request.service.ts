import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  EmailOutbox,
  FieldCipher,
  PrismaService,
  getErrorMessage,
  TRADE_IN_CLOSED_STATUSES,
  TRADE_IN_REQUEST_RETENTION_MONTHS,
  loadTradeInDevice,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  CreateTradeInRequestDto,
  Paginated,
  TradeInPayoutInput,
  TradeInRequestDeviceResponse,
  TradeInRequestListItem,
  TradeInRequestQuery,
  TradeInRequestReceipt,
  TradeInRequestResponse,
  TradeInRequestStatus,
  UpdateTradeInRequestDto,
} from '@app/shared';
import { priceDevice, type PricedDevice } from './priced-device';

const FIRST_NUMBER = 1001;
// Two baskets arriving together may take the same number: the loser tries again
const NUMBER_ATTEMPTS = 3;

const listInclude = {
  devices: { select: { offer: true, finalPrice: true } },
} satisfies Prisma.TradeInRequestInclude;
type ListRow = Prisma.TradeInRequestGetPayload<{ include: typeof listInclude }>;

const detailInclude = {
  devices: { orderBy: { position: 'asc' } },
} satisfies Prisma.TradeInRequestInclude;
type DetailRow = Prisma.TradeInRequestGetPayload<{
  include: typeof detailInclude;
}>;

type PayoutDetails = NonNullable<TradeInRequestResponse['payout']>;

const isClosed = (status: TradeInRequestStatus) =>
  (TRADE_IN_CLOSED_STATUSES as readonly string[]).includes(status);

/** The sum of the final prices, once every device has one. */
function finalTotal(devices: { finalPrice: Prisma.Decimal | null }[]) {
  if (devices.length === 0 || devices.some((d) => d.finalPrice === null)) {
    return null;
  }
  return devices.reduce((sum, d) => sum + Number(d.finalPrice), 0);
}

/** When a request closed at `closedAt` has its personal data erased. */
export function erasesAt(closedAt: Date): Date {
  const date = new Date(closedAt);
  date.setUTCMonth(date.getUTCMonth() + TRADE_IN_REQUEST_RETENTION_MONTHS);
  return date;
}

/**
 * Trade-in requests (docs/design/trade-in.md step 4): a customer's sale basket from
 * the store, recalculated on arrival, then handled on the Trade-ins screen.
 */
@Injectable()
export class TradeInRequestService {
  private readonly logger = new Logger(TradeInRequestService.name);
  private readonly cipher = FieldCipher.fromEnv();

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailOutbox,
  ) {}

  async create(
    tenantId: string,
    shopifyCustomerId: string | null,
    dto: CreateTradeInRequestDto,
  ): Promise<TradeInRequestReceipt> {
    const priced = await this.priceBasket(tenantId, dto);
    const offerTotal = priced.reduce((sum, d) => sum + d.offer, 0);
    const data = {
      tenantId,
      customerName: dto.customer.name,
      email: dto.customer.email,
      phone: dto.customer.phone,
      street: dto.customer.street,
      postalCode: dto.customer.postalCode,
      city: dto.customer.city,
      shopifyCustomerId,
      payoutMethod: dto.payout.method,
      payoutDetails: this.sealPayout(tenantId, dto.payout),
      offerTotal,
      devices: {
        create: priced.map((device, position) => ({
          tenantId,
          entityId: device.entityId,
          deviceName: device.deviceName,
          storage: device.storage,
          attributes: device.attributes,
          answers: device.answers,
          basePrice: device.basePrice,
          offer: device.offer,
          position,
        })),
      },
    };

    const request = await this.createNumbered(tenantId, data);
    this.logger.log({
      event: 'trade_in_request_received',
      tenantId,
      number: request.number,
      devices: priced.length,
      offerTotal,
    });
    await this.queueReceivedEmails(tenantId, request, dto, priced, offerTotal);
    return {
      number: request.number,
      offerTotal,
      devices: priced.map((d) => ({
        deviceName: d.deviceName,
        storage: d.storage,
        offer: d.offer,
      })),
    };
  }

  async findAll(
    tenantId: string,
    query: TradeInRequestQuery,
  ): Promise<Paginated<TradeInRequestListItem>> {
    const where: Prisma.TradeInRequestWhereInput = {
      tenantId,
      ...(query.status && { status: query.status }),
      ...(query.search && { OR: this.searchWhere(query.search) }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.tradeInRequest.findMany({
        where,
        include: listInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.tradeInRequest.count({ where }),
    ]);
    return toPage(
      rows.map((row) => this.toListItem(row)),
      total,
      query,
    );
  }

  async findOne(tenantId: string, id: string): Promise<TradeInRequestResponse> {
    const row = await this.prisma.tradeInRequest.findFirst({
      where: { id, tenantId },
      include: detailInclude,
    });
    if (!row) throw new NotFoundException('Trade-in request not found');
    return this.toResponse(row);
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateTradeInRequestDto,
  ): Promise<TradeInRequestResponse> {
    const existing = await this.findOne(tenantId, id);
    const deviceIds = new Set(existing.devices.map((d) => d.id));
    const unknown = dto.devices?.find((d) => !deviceIds.has(d.id));
    if (unknown) {
      throw new BadRequestException(
        `Device ${unknown.id} is not part of this request`,
      );
    }

    const closedAt =
      dto.status === undefined
        ? undefined
        : isClosed(dto.status)
          ? existing.closedAt
            ? new Date(existing.closedAt)
            : new Date()
          : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.tradeInRequest.updateMany({
        where: { id, tenantId },
        data: {
          ...(dto.status !== undefined && { status: dto.status, closedAt }),
          ...(dto.note !== undefined && { note: dto.note }),
        },
      });
      for (const device of dto.devices ?? []) {
        await tx.tradeInRequestDevice.updateMany({
          where: { id: device.id, requestId: id, tenantId },
          data: { finalPrice: device.finalPrice },
        });
      }
    });
    return this.findOne(tenantId, id);
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    const { count } = await this.prisma.tradeInRequest.deleteMany({
      where: { id, tenantId },
    });
    if (count === 0) throw new NotFoundException('Trade-in request not found');
    this.logger.log({ event: 'trade_in_request_deleted', tenantId, id });
    return { success: true };
  }

  /**
   * Erases name, contact, address and payout details of every request closed longer
   * than the retention period, in all tenants (maintenance; runs on a timer).
   */
  async eraseExpired(now = new Date()): Promise<number> {
    const cutoff = new Date(now);
    cutoff.setUTCMonth(
      cutoff.getUTCMonth() - TRADE_IN_REQUEST_RETENTION_MONTHS,
    );
    const { count } = await this.prisma.tradeInRequest.updateMany({
      where: { closedAt: { lt: cutoff }, erasedAt: null },
      data: {
        customerName: null,
        email: null,
        phone: null,
        street: null,
        postalCode: null,
        city: null,
        shopifyCustomerId: null,
        payoutDetails: null,
        erasedAt: now,
      },
    });
    if (count > 0) {
      this.logger.log({ event: 'trade_in_requests_erased', count });
    }
    return count;
  }

  // Each device priced from the tenant's current data; every problem is reported at once
  private async priceBasket(
    tenantId: string,
    dto: CreateTradeInRequestDto,
  ): Promise<(PricedDevice & { entityId: string; deviceName: string })[]> {
    const slugs = [...new Set(dto.devices.map((d) => d.device))];
    const entities = await this.prisma.entity.findMany({
      where: { tenantId, slug: { in: slugs } },
      select: { id: true, name: true, slug: true },
    });
    const bySlug = new Map(entities.map((e) => [e.slug, e]));
    const devices = new Map(
      await Promise.all(
        entities.map(
          async (e) =>
            [
              e.id,
              await loadTradeInDevice(this.prisma, tenantId, e.id),
            ] as const,
        ),
      ),
    );

    const problems: string[] = [];
    const priced: (PricedDevice & { entityId: string; deviceName: string })[] =
      [];
    for (const input of dto.devices) {
      const entity = bySlug.get(input.device);
      const device = entity && devices.get(entity.id);
      if (!entity || !device || device.prices.length === 0) {
        problems.push(`${input.device} is not bought`);
        continue;
      }
      const result = priceDevice(entity.name, device, input);
      if (typeof result === 'string') {
        problems.push(result);
      } else {
        priced.push({
          ...result,
          entityId: entity.id,
          deviceName: entity.name,
        });
      }
    }
    if (problems.length > 0) {
      throw new BadRequestException(problems);
    }
    return priced;
  }

  /**
   * Emails 1 and 2 (docs/design/emails.md): the customer's confirmation and the shop's
   * alert, once per request. The request is saved and the customer has the receipt
   * whatever happens here, so a queue that cannot be reached is logged, not thrown:
   * an error would make the customer send the basket again.
   */
  private async queueReceivedEmails(
    tenantId: string,
    request: { id: string; number: number },
    dto: CreateTradeInRequestDto,
    priced: (PricedDevice & { deviceName: string })[],
    offerTotal: number,
  ): Promise<void> {
    const data = {
      number: request.number,
      devices: priced.map((device) => ({
        name: device.deviceName,
        storage: device.storage,
        offer: device.offer,
      })),
      offerTotal,
      payoutMethod: dto.payout.method,
    };
    const ref = { resourceType: 'trade_in_request', resourceId: request.id };
    try {
      await this.emails.queue({
        tenantId,
        kind: 'trade_in_request_received',
        to: dto.customer.email,
        data: { ...data, customerName: dto.customer.name },
        ref,
        onceKey: `trade_in_request:${request.id}:received`,
      });
      await this.emails.queue({
        tenantId,
        kind: 'trade_in_request_alert',
        data,
        ref,
        onceKey: `trade_in_request:${request.id}:alert`,
      });
    } catch (error) {
      this.logger.error({
        event: 'trade_in_request_emails_not_queued',
        tenantId,
        number: request.number,
        error: getErrorMessage(error),
      });
    }
  }

  private async createNumbered(
    tenantId: string,
    data: Omit<Prisma.TradeInRequestUncheckedCreateInput, 'number'>,
  ) {
    for (let attempt = 1; ; attempt++) {
      const last = await this.prisma.tradeInRequest.findFirst({
        where: { tenantId },
        orderBy: { number: 'desc' },
        select: { number: true },
      });
      try {
        return await this.prisma.tradeInRequest.create({
          data: { ...data, number: (last?.number ?? FIRST_NUMBER - 1) + 1 },
          select: { id: true, number: true },
        });
      } catch (error) {
        const taken =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!taken || attempt >= NUMBER_ATTEMPTS) throw error;
      }
    }
  }

  private searchWhere(search: string): Prisma.TradeInRequestWhereInput[] {
    const contains = { contains: search, mode: 'insensitive' as const };
    const number = /^#?\d{1,9}$/.test(search)
      ? Number(search.replace('#', ''))
      : null;
    return [
      ...(number !== null ? [{ number }] : []),
      { customerName: contains },
      { email: contains },
      { phone: contains },
    ];
  }

  private sealPayout(tenantId: string, payout: TradeInPayoutInput) {
    const { method, ...details } = payout;
    if (method === 'store_credit') return null;
    return this.cipher.encrypt(
      JSON.stringify(details),
      this.payoutContext(tenantId),
    );
  }

  private readPayout(row: DetailRow): PayoutDetails | null {
    if (!row.payoutDetails) return null;
    return JSON.parse(
      this.cipher.decrypt(row.payoutDetails, this.payoutContext(row.tenantId)),
    ) as PayoutDetails;
  }

  // Binds the ciphertext to the column and tenant
  private payoutContext(tenantId: string) {
    return `TradeInRequest.payoutDetails:${tenantId}`;
  }

  private toListItem(row: ListRow): TradeInRequestListItem {
    return {
      id: row.id,
      number: row.number,
      status: row.status,
      customerName: row.customerName,
      email: row.email,
      payoutMethod: row.payoutMethod,
      deviceCount: row.devices.length,
      offerTotal: Number(row.offerTotal),
      finalTotal: finalTotal(row.devices),
      createdAt: row.createdAt.toISOString(),
      erasedAt: row.erasedAt?.toISOString() ?? null,
    };
  }

  private toResponse(row: DetailRow): TradeInRequestResponse {
    return {
      ...this.toListItem(row),
      phone: row.phone,
      street: row.street,
      postalCode: row.postalCode,
      city: row.city,
      shopifyCustomerId: row.shopifyCustomerId,
      payout: this.readPayout(row),
      note: row.note,
      closedAt: row.closedAt?.toISOString() ?? null,
      erasesAt:
        row.closedAt && !row.erasedAt
          ? erasesAt(row.closedAt).toISOString()
          : null,
      updatedAt: row.updatedAt.toISOString(),
      devices: row.devices.map((d): TradeInRequestDeviceResponse => ({
        id: d.id,
        entityId: d.entityId,
        deviceName: d.deviceName,
        storage: d.storage,
        attributes: d.attributes as TradeInRequestDeviceResponse['attributes'],
        answers: d.answers as TradeInRequestDeviceResponse['answers'],
        basePrice: Number(d.basePrice),
        offer: Number(d.offer),
        finalPrice: d.finalPrice === null ? null : Number(d.finalPrice),
      })),
    };
  }
}
