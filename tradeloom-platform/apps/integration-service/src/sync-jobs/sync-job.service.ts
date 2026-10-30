import { Injectable, NotFoundException } from '@nestjs/common';
import {
  PrismaService,
  capped,
  MAX_LIST_RESULTS,
  pageArgs,
  toPage,
} from '@app/shared';
import type {
  Provider,
  CreateSyncJobDto,
  Paginated,
  SyncJobQuery,
  UpdateSyncJobDto,
} from '@app/shared';
import { Prisma, SyncJob } from '@prisma/client';

@Injectable()
export class SyncJobService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateSyncJobDto): Promise<SyncJob> {
    return this.prisma.syncJob.create({
      data: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceId: dto.resourceId,
        targetType: dto.targetType,
        action: dto.action,
        status: dto.status ?? 'pending',
      },
    });
  }

  async findPage(
    tenantId: string,
    query: SyncJobQuery,
  ): Promise<Paginated<SyncJob>> {
    const where: Prisma.SyncJobWhereInput = {
      tenantId,
      ...(query.provider && { provider: query.provider }),
      ...(query.status && { status: query.status }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.syncJob.findMany({
        where,
        // id breaks createdAt ties so rows cannot move between pages
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.syncJob.count({ where }),
    ]);
    return toPage(rows, total, query);
  }

  async findOne(tenantId: string, id: string): Promise<SyncJob> {
    const job = await this.prisma.syncJob.findFirst({
      where: { id, tenantId },
    });

    if (!job) {
      throw new NotFoundException(`Sync job with ID '${id}' not found`);
    }

    return job;
  }

  async findPending(tenantId: string, provider?: Provider): Promise<SyncJob[]> {
    return capped(
      await this.prisma.syncJob.findMany({
        where: {
          tenantId,
          status: 'pending',
          ...(provider && { provider }),
        },
        orderBy: { createdAt: 'asc' },
        take: MAX_LIST_RESULTS,
      }),
      'sync-job.findPending',
    );
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateSyncJobDto,
  ): Promise<SyncJob> {
    await this.findOne(tenantId, id);

    return this.prisma.syncJob.update({
      where: { id },
      data: dto,
    });
  }

  async remove(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);

    await this.prisma.syncJob.delete({
      where: { id },
    });

    return { success: true };
  }
}
