import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, apiError } from '@app/shared';
import type { EmailJob } from '@app/shared';

const listedColumns = {
  id: true,
  kind: true,
  status: true,
  error: true,
  sentAt: true,
  createdAt: true,
} satisfies Prisma.EmailMessageSelect;

// An SMTP error can quote the recipient; the log holds no addresses
export const withoutAddresses = (text: string): string =>
  text.replace(/[^\s<>"'@,;:]+@[^\s<>"'@,;:]+/g, '<address>');

/** The email log (EmailMessage): what was sent about a record, and when */
@Injectable()
export class EmailLogService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The log row of a job about to be sent, or null when it must not be sent: its
   * `onceKey` was already sent, or another job holds it. A job that failed for good
   * gives its key to the next one.
   */
  async start(jobId: string, job: EmailJob): Promise<string | null> {
    const own = await this.prisma.emailMessage.findUnique({
      where: { jobId },
      select: { id: true },
    });
    if (own) return own.id; // a retry of this job

    if (job.onceKey) {
      const earlier = await this.prisma.emailMessage.findUnique({
        where: {
          tenantId_onceKey: { tenantId: job.tenantId, onceKey: job.onceKey },
        },
        select: { id: true, status: true },
      });
      if (earlier) {
        if (earlier.status !== 'failed') return null;
        const taken = await this.prisma.emailMessage.updateMany({
          where: { id: earlier.id, tenantId: job.tenantId, status: 'failed' },
          data: { jobId, status: 'queued', error: null },
        });
        return taken.count === 1 ? earlier.id : null;
      }
    }

    try {
      const created = await this.prisma.emailMessage.create({
        data: {
          tenantId: job.tenantId,
          kind: job.kind,
          refType: job.ref.resourceType,
          refId: job.ref.resourceId,
          onceKey: job.onceKey ?? null,
          jobId,
        },
        select: { id: true },
      });
      return created.id;
    } catch (error) {
      // Another job took the same key meanwhile
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return null;
      }
      throw error;
    }
  }

  async sent(id: string, providerMessageId: string): Promise<void> {
    await this.prisma.emailMessage.update({
      where: { id },
      data: {
        status: 'sent',
        sentAt: new Date(),
        providerMessageId,
        error: null,
      },
    });
  }

  /** An attempt failed: `final` when no retry follows */
  async failed(id: string, error: string, final: boolean): Promise<void> {
    await this.prisma.emailMessage.update({
      where: { id },
      data: {
        error: withoutAddresses(error),
        ...(final && { status: 'failed' }),
      },
    });
  }

  list(tenantId: string, resourceType: string, resourceId: string) {
    return this.prisma.emailMessage.findMany({
      where: { tenantId, refType: resourceType, refId: resourceId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: listedColumns,
    });
  }

  /** A failed email's job id, for "Send again" (404 outside the tenant, 409 unless failed) */
  async failedJobId(tenantId: string, id: string): Promise<string> {
    const message = await this.prisma.emailMessage.findFirst({
      where: { id, tenantId },
      select: { status: true, jobId: true },
    });
    if (!message) throw new NotFoundException(apiError('emailNotFound'));
    if (message.status !== 'failed') {
      throw new ConflictException(apiError('onlyFailedResend'));
    }
    return message.jobId;
  }

  async requeued(tenantId: string, id: string): Promise<void> {
    await this.prisma.emailMessage.updateMany({
      where: { id, tenantId, status: 'failed' },
      data: { status: 'queued' },
    });
  }
}
