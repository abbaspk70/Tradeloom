import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import type { ChatPriceList } from '@prisma/client';
import {
  EmailOutbox,
  GOOGLE_SHEETS_ORIGIN,
  PrismaService,
  apiError,
  isApiErrorCode,
  isPublishedSheetCsv,
  ChatPriceListProblemSchema,
  parseCSV,
  readSimpleServiceCsv,
  shopDate,
  uiLanguageOf,
} from '@app/shared';
import type {
  ChatPriceListProblem,
  ChatPriceListResponse,
  ChatSimpleServiceImportResult,
  ReadChatPriceListDto,
  SaveChatPriceListDto,
} from '@app/shared';
import { ChatPageQueue } from './chat-page-queue';
import { ChatSimpleServices } from './chat-simple-services';
import { PRICE_LIST_LIMITS, PageReadError, fetchPage } from './page-fetch';

// The file's problems kept for the screen; the rest are counted
const KEPT_PROBLEMS = 20;
// A read is held when it would remove more than half of at least this many services
const HOLD_FROM = 10;

/**
 * Whether a read would remove so much of the list that it is more likely a broken file (an
 * empty sheet, a script's error page as CSV) than the shop's real list: held until the shop
 * applies it
 */
export const holdsRead = (removing: number, existing: number) =>
  existing >= HOLD_FROM && removing * 2 > existing;

/** What one read came to */
export type PriceListOutcome =
  | { status: 'read'; result: ChatSimpleServiceImportResult }
  | {
      status: 'failed' | 'held';
      problem: ChatPriceListProblem;
      // A read error likely to pass (a timeout): emailed only when the next read fails too
      passing?: boolean;
    };

/**
 * A chat-only shop's price list from a link (docs/design/chatbot.md L6): a CSV file in Import
 * CSV's columns that chat-service reads every night (and at once when saved or asked) and
 * applies as the import does with "the file becomes the list": added, updated and removed by
 * name, all or nothing, within the plan's limit. A read that fails, or would remove most of
 * the services, changes nothing; the admins are emailed once per run of such reads.
 */
@Injectable()
export class ChatPriceLists {
  private readonly logger = new Logger(ChatPriceLists.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly services: ChatSimpleServices,
    private readonly queue: ChatPageQueue,
    private readonly outbox: EmailOutbox,
  ) {}

  async get(tenantId: string): Promise<ChatPriceListResponse | null> {
    const row = await this.prisma.chatPriceList.findUnique({
      where: { tenantId },
    });
    return row && toResponse(row);
  }

  /** Saves the address and reads it at once; null stops reading (the services stay) */
  async save(
    tenantId: string,
    dto: SaveChatPriceListDto,
  ): Promise<ChatPriceListResponse | null> {
    if (dto.url === null) {
      await this.prisma.chatPriceList.deleteMany({ where: { tenantId } });
      return null;
    }
    const url = new URL(dto.url);
    if (url.origin === GOOGLE_SHEETS_ORIGIN) {
      if (!isPublishedSheetCsv(url)) {
        throw new BadRequestException(apiError('priceListSheetNotPublished'));
      }
    } else if (!(await this.allowedOrigins(tenantId)).has(url.origin)) {
      throw new BadRequestException(
        apiError('priceListNotAllowed', { origin: url.origin }),
      );
    }
    const fresh = {
      url: dto.url,
      status: 'waiting' as const,
      problem: Prisma.DbNull,
      failures: 0,
      alerted: false,
    };
    const row = await this.prisma.chatPriceList.upsert({
      where: { tenantId },
      create: { tenantId, ...fresh },
      update: fresh,
    });
    await this.queue.readPriceList(tenantId, false);
    return toResponse(row);
  }

  /** Read now (Read again, or Apply for a held read) */
  async readNow(
    tenantId: string,
    dto: ReadChatPriceListDto,
  ): Promise<ChatPriceListResponse> {
    const { count } = await this.prisma.chatPriceList.updateMany({
      where: { tenantId },
      data: { status: 'waiting' },
    });
    if (count === 0) {
      throw new NotFoundException(apiError('priceListNotFound'));
    }
    await this.queue.readPriceList(tenantId, dto.applyRemovals ?? false);
    return toResponse(
      await this.prisma.chatPriceList.findUniqueOrThrow({
        where: { tenantId },
      }),
    );
  }

  /** The nightly round: every shop with a price list and the chat */
  async queueAll(at: Date = new Date()): Promise<number> {
    const rows = await this.prisma.chatPriceList.findMany({
      where: { tenant: { features: { has: 'chat' } } },
      select: { tenantId: true },
    });
    await this.queue.readPriceLists(
      rows.map((row) => row.tenantId),
      shopDate(at),
    );
    this.logger.log({ event: 'chat_price_lists_queued', shops: rows.length });
    return rows.length;
  }

  /** One read (the worker's job): fetched, checked, applied or held, and its result stored */
  async read(tenantId: string, applyRemovals: boolean): Promise<void> {
    const [row, allowed, tenant] = await Promise.all([
      this.prisma.chatPriceList.findUnique({ where: { tenantId } }),
      this.allowedOrigins(tenantId),
      // Read-only: the plan's features (billing-service writes them)
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { features: true },
      }),
    ]);
    // Removed meanwhile, or the plan no longer has the chat
    if (!row || !tenant?.features.includes('chat')) return;
    let outcome: PriceListOutcome;
    try {
      const sheet = isPublishedSheetCsv(new URL(row.url));
      const fetched = await fetchPage(
        row.url,
        (origin) => allowed.has(origin) || (sheet && isGoogleFile(origin)),
        'csv',
        PRICE_LIST_LIMITS,
      );
      outcome = await this.apply(tenantId, fetched.body, applyRemovals);
    } catch (error: unknown) {
      if (!(error instanceof PageReadError)) throw error;
      outcome = {
        status: 'failed',
        problem: { kind: 'read', message: error.message },
        passing: error.passing,
      };
    }
    await this.record(row, outcome);
  }

  /** The file as the import's rows, dry run first; applied unless it fails or is held */
  async apply(
    tenantId: string,
    text: string,
    applyRemovals: boolean,
  ): Promise<PriceListOutcome> {
    const { rows, errors } = readSimpleServiceCsv(parseCSV(text));
    if (errors.length > 0) {
      return {
        status: 'failed',
        problem: {
          kind: 'file',
          count: errors.length,
          problems: errors.slice(0, KEPT_PROBLEMS),
        },
      };
    }
    try {
      const dto = { rows, removeMissing: true };
      const dry = await this.services.import(tenantId, {
        ...dto,
        dryRun: true,
      });
      // The shop's services: those the file names and those it would remove
      const existing = dry.updated + dry.unchanged + dry.removed;
      if (!applyRemovals && holdsRead(dry.removed, existing)) {
        return {
          status: 'held',
          problem: { kind: 'wouldRemove', removing: dry.removed, existing },
        };
      }
      const changes = dry.created + dry.updated + dry.removed;
      const result =
        changes === 0
          ? dry
          : await this.services.import(tenantId, { ...dto, dryRun: false });
      return { status: 'read', result: { ...result, dryRun: false } };
    } catch (error: unknown) {
      const problem = importProblem(error);
      if (!problem) throw error;
      return { status: 'failed', problem };
    }
  }

  private async record(
    row: ChatPriceList,
    outcome: PriceListOutcome,
  ): Promise<void> {
    const { tenantId } = row;
    const now = new Date();
    if (outcome.status === 'read') {
      const { created, updated, unchanged, removed } = outcome.result;
      await this.prisma.chatPriceList.updateMany({
        where: { tenantId },
        data: {
          status: 'read',
          problem: Prisma.DbNull,
          created,
          updated,
          unchanged,
          removed,
          failures: 0,
          alerted: false,
          readAt: now,
          appliedAt: now,
        },
      });
      this.logger.log({
        event: 'chat_price_list_read',
        tenantId,
        created,
        updated,
        unchanged,
        removed,
      });
      return;
    }
    const failures = row.failures + 1;
    // Once per run of failed or held reads; a passing read error only from the second night
    const alert =
      !row.alerted &&
      (outcome.status === 'held' || !outcome.passing || failures >= 2);
    await this.prisma.chatPriceList.updateMany({
      where: { tenantId },
      data: {
        status: outcome.status,
        problem: outcome.problem,
        failures,
        alerted: row.alerted || alert,
        readAt: now,
      },
    });
    this.logger.warn({
      event: 'chat_price_list_not_applied',
      tenantId,
      status: outcome.status,
      reason: outcome.problem.kind,
      failures,
    });
    if (alert) await this.emailAdmins(tenantId, outcome.problem, now);
  }

  private async emailAdmins(
    tenantId: string,
    problem: ChatPriceListProblem,
    at: Date,
  ): Promise<void> {
    const [admins, profile, tenant] = await Promise.all([
      // Read-only: the shop's admins (auth-service's table), within the shop
      this.prisma.user.findMany({
        where: { tenantId, role: UserRole.TENANT_ADMIN, isActive: true },
        select: { id: true, email: true, language: true },
      }),
      // Read-only: the shop's name as its customers know it (tenant-service's table)
      this.prisma.businessProfile.findUnique({
        where: { tenantId },
        select: { name: true },
      }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { name: true },
      }),
    ]);
    const data = {
      shopName: profile?.name ?? tenant?.name ?? '',
      reason: problem.kind,
      removing: problem.kind === 'wouldRemove' ? problem.removing : 0,
      existing: problem.kind === 'wouldRemove' ? problem.existing : 0,
    };
    for (const admin of admins) {
      await this.outbox.queue({
        tenantId,
        kind: 'chat_price_list_problem',
        to: admin.email,
        // Each admin's language, else the shop's (docs/design/languages.md, step 3)
        language: uiLanguageOf(admin.language),
        data,
        ref: { resourceType: 'chat_price_list', resourceId: tenantId },
        // A retried job sends one email a day per admin
        onceKey: `chat_price_list_problem:${shopDate(at)}:${admin.id}`,
      });
    }
  }

  private async allowedOrigins(tenantId: string): Promise<Set<string>> {
    const settings = await this.prisma.chatSettings.findUnique({
      where: { tenantId },
      select: { allowedOrigins: true },
    });
    return new Set(settings?.allowedOrigins ?? []);
  }
}

/**
 * Where a published Google Sheet's file is: docs.google.com answers with a redirect to one
 * of Google's sheet export hosts (only those: other googleusercontent.com hosts serve what
 * Google's users write, Apps Script's output)
 */
const isGoogleFile = (origin: string) =>
  origin === GOOGLE_SHEETS_ORIGIN ||
  /^https:\/\/doc-[a-z0-9-]+-sheets\.googleusercontent\.com$/.test(origin);

/** An import's refusal with a code (the plan's limit, a name twice), as the screen shows it */
function importProblem(error: unknown): ChatPriceListProblem | null {
  if (!(error instanceof HttpException)) return null;
  const body = error.getResponse();
  if (typeof body !== 'object' || body === null) return null;
  const { code, message, values } = body as {
    code?: unknown;
    message?: unknown;
    values?: Record<string, string | number>;
  };
  if (!isApiErrorCode(code)) return null;
  return {
    kind: 'import',
    code,
    message: typeof message === 'string' ? message : code,
    ...(values && { values }),
  };
}

function toResponse(row: ChatPriceList): ChatPriceListResponse {
  const problem = ChatPriceListProblemSchema.safeParse(row.problem);
  return {
    url: row.url,
    status: row.status,
    problem: problem.success ? problem.data : null,
    created: row.created,
    updated: row.updated,
    unchanged: row.unchanged,
    removed: row.removed,
    readAt: row.readAt?.toISOString() ?? null,
    appliedAt: row.appliedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}
