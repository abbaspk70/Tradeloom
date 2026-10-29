import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import type { CreateSyncJobDto, UpdateSyncJobDto } from '@app/shared';
import { SyncJob } from '@prisma/client';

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

  async findAll(
    tenantId: string,
    provider?: string,
    status?: string,
  ): Promise<SyncJob[]> {
    return capped(
      await this.prisma.syncJob.findMany({
        where: {
          tenantId,
          ...(provider && { provider }),
          ...(status && { status }),
        },
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'sync-job.findAll',
    );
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

  async findPending(tenantId: string, provider?: string): Promise<SyncJob[]> {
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

  async remove(tenantId: string, id: string): Promise<{ deleted: boolean }> {
    await this.findOne(tenantId, id);

    await this.prisma.syncJob.delete({
      where: { id },
    });

    return { deleted: true };
  }
}
