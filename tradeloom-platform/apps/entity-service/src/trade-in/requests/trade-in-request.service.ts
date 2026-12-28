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
  TRADE_IN_FINAL_PRICE_STATUSES,
  TRADE_IN_NOTIFY_STATUSES,
  afterMonths,
  retentionTakesEffectAt,
  loadTradeInDevice,
  pageArgs,
  sumMoney,
  toPage,
} from '@app/shared';
import type {
  CreateTradeInRequestDto,
  EmailKind,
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

type NotifyStatus = (typeof TRADE_IN_NOTIFY_STATUSES)[number];
const isNotifyStatus = (status: TradeInRequestStatus): status is NotifyStatus =>
  (TRADE_IN_NOTIFY_STATUSES as readonly string[]).includes(status);

/** The sum of the final prices, once every device has one. */
function finalTotal(devices: { finalPrice: Prisma.Decimal | null }[]) {
  if (devices.length === 0 || devices.some((d) => d.finalPrice === null)) {
    return null;
  }
  return sumMoney(devices.map((d) => Number(d.finalPrice)));
}

/** When a request closed at `closedAt` has its personal data erased. */
export function erasesAt(closedAt: Date, closedMonths: number): Date {
  return afterMonths(closedAt, closedMonths);
}

// The operator's trade-in periods: RetentionSettings is tenant-service's, read only here
// (docs/design/personal-data.md)
const retentionSelect = {
  tradeInClosedMonths: true,
  tradeInOpenMonths: true,
  updatedAt: true,
} satisfies Prisma.RetentionSettingsSelect;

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
    const offerTotal = sumMoney(priced.map((d) => d.offer));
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
    const [row, retention] = await Promise.all([
      this.prisma.tradeInRequest.findFirst({
        where: { id, tenantId },
        include: detailInclude,
      }),
      this.retention(),
    ]);
    if (!row) throw new NotFoundException('Trade-in request not found');
    return this.toResponse(row, retention.tradeInClosedMonths);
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

    const notify = this.statusToNotify(existing, dto);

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
          ...(dto.customerNote !== undefined && {
            customerNote: dto.customerNote,
          }),
          ...(dto.returnMethod !== undefined && {
            returnMethod: dto.returnMethod,
          }),
        },
      });
      for (const device of dto.devices ?? []) {
        await tx.tradeInRequestDevice.updateMany({
          where: { id: device.id, requestId: id, tenantId },
          data: { finalPrice: device.finalPrice },
        });
      }
    });
    const saved = await this.findOne(tenantId, id);
    if (notify) await this.queueStatusEmail(tenantId, saved, notify);
    return saved;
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
  /**
   * Erases the personal data of requests closed `tradeInClosedMonths` ago, and of requests
   * never closed and unchanged for `tradeInOpenMonths` (when set). Waits while a saved
   * change of the periods is younger than a day, as the shop deletions do.
   */
  async eraseExpired(now = new Date()): Promise<number> {
    const retention = await this.retention();
    if (retentionTakesEffectAt(retention.updatedAt) > now) return 0;
    const open = retention.tradeInOpenMonths;
    const { count } = await this.prisma.tradeInRequest.updateMany({
      where: {
        erasedAt: null,
        OR: [
          {
            closedAt: {
              lt: afterMonths(now, -retention.tradeInClosedMonths),
            },
          },
          ...(open === null
            ? []
            : [{ closedAt: null, updatedAt: { lt: afterMonths(now, -open) } }]),
        ],
      },
      data: {
        customerName: null,
        email: null,
        phone: null,
        street: null,
        postalCode: null,
        city: null,
        shopifyCustomerId: null,
        payoutDetails: null,
        customerNote: null,
        // The shop's own note may name the customer too
        note: null,
        erasedAt: now,
      },
    });
    if (count > 0) {
      this.logger.log({ event: 'trade_in_requests_erased', count });
    }
    return count;
  }

  private retention() {
    return this.prisma.retentionSettings.findUniqueOrThrow({
      where: { id: 1 },
      select: retentionSelect,
    });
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
        finalPrice: null,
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

  /**
   * The status whose email this update sends (emails 3–6), or null: only with "Notify
   * the customer" and a status that changes to one that emails. Refused before anything
   * is written when the email could not say what it must.
   */
  private statusToNotify(
    existing: TradeInRequestResponse,
    dto: UpdateTradeInRequestDto,
  ): NotifyStatus | null {
    const status = dto.status;
    if (
      !dto.notifyCustomer ||
      status === undefined ||
      status === existing.status ||
      !isNotifyStatus(status)
    ) {
      return null;
    }
    if (!existing.email) {
      throw new BadRequestException(
        'The customer cannot be notified: the request has no e-mail address',
      );
    }
    const finalPrices = new Map(
      existing.devices.map((device) => [device.id, device.finalPrice]),
    );
    for (const device of dto.devices ?? []) {
      finalPrices.set(device.id, device.finalPrice);
    }
    if (
      (TRADE_IN_FINAL_PRICE_STATUSES as readonly string[]).includes(status) &&
      [...finalPrices.values()].some((price) => price === null)
    ) {
      throw new BadRequestException(
        'Enter a final price for every device before notifying the customer',
      );
    }
    const returnMethod =
      dto.returnMethod === undefined ? existing.returnMethod : dto.returnMethod;
    if (status === 'returned' && !returnMethod) {
      throw new BadRequestException(
        'Choose how the device goes back (by post or collected in the shop) before notifying the customer',
      );
    }
    return status;
  }

  /**
   * Emails 3–6 (docs/design/emails.md) after the status is saved, once per request and
   * status. Like the received emails, a queue that cannot be reached is logged, not
   * thrown: the status is saved, and the request window shows the email missing.
   */
  private async queueStatusEmail(
    tenantId: string,
    request: TradeInRequestResponse,
    status: NotifyStatus,
  ): Promise<void> {
    const kind: EmailKind = {
      device_arrived: 'trade_in_device_arrived' as const,
      final_price:
        request.finalTotal !== null && request.finalTotal < request.offerTotal
          ? ('trade_in_final_price_lower' as const)
          : ('trade_in_final_price_confirmed' as const),
      paid: 'trade_in_paid' as const,
      returned:
        request.returnMethod === 'pickup'
          ? ('trade_in_returned_pickup' as const)
          : ('trade_in_returned_post' as const),
    }[status];
    try {
      await this.emails.queue({
        tenantId,
        kind,
        to: request.email ?? undefined,
        data: {
          number: request.number,
          customerName: request.customerName ?? '',
          devices: request.devices.map((device) => ({
            name: device.deviceName,
            storage: device.storage,
            offer: device.offer,
            finalPrice: device.finalPrice,
          })),
          offerTotal: request.offerTotal,
          finalTotal: request.finalTotal,
          payoutMethod: request.payoutMethod,
          customerNote: request.customerNote,
        },
        ref: { resourceType: 'trade_in_request', resourceId: request.id },
        onceKey: `trade_in_request:${request.id}:${status}`,
      });
    } catch (error) {
      this.logger.error({
        event: 'trade_in_status_email_not_queued',
        tenantId,
        number: request.number,
        status,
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

  private toResponse(
    row: DetailRow,
    closedMonths: number,
  ): TradeInRequestResponse {
    return {
      ...this.toListItem(row),
      phone: row.phone,
      street: row.street,
      postalCode: row.postalCode,
      city: row.city,
      shopifyCustomerId: row.shopifyCustomerId,
      payout: this.readPayout(row),
      note: row.note,
      customerNote: row.customerNote,
      returnMethod: row.returnMethod,
      closedAt: row.closedAt?.toISOString() ?? null,
      erasesAt:
        row.closedAt && !row.erasedAt
          ? erasesAt(row.closedAt, closedMonths).toISOString()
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
