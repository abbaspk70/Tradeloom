import { Injectable } from '@nestjs/common';
import { PrismaService, pageArgs, toPage } from '@app/shared';
import type {
  CreateIntegrationLogDto,
  IntegrationLogQuery,
  Paginated,
} from '@app/shared';
import { IntegrationLog, Prisma } from '@prisma/client';

@Injectable()
export class IntegrationLogService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    tenantId: string,
    dto: CreateIntegrationLogDto,
  ): Promise<IntegrationLog> {
    return this.prisma.integrationLog.create({
      data: {
        tenantId,
        provider: dto.provider,
        resourceType: dto.resourceType,
        resourceId: dto.resourceId,
        level: dto.level,
        message: dto.message,
        payload: dto.payload as Prisma.InputJsonValue,
      },
    });
  }

  async findPage(
    tenantId: string,
    query: IntegrationLogQuery,
  ): Promise<Paginated<IntegrationLog>> {
    const where: Prisma.IntegrationLogWhereInput = {
      tenantId,
      ...(query.provider && { provider: query.provider }),
      ...(query.level && { level: query.level }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.integrationLog.findMany({
        where,
        // id breaks createdAt ties so rows cannot move between pages
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(query),
      }),
      this.prisma.integrationLog.count({ where }),
    ]);
    return toPage(rows, total, query);
  }

  async findByResource(
    tenantId: string,
    resourceType: string,
    resourceId: string,
    limit: number = 50,
  ): Promise<IntegrationLog[]> {
    return this.prisma.integrationLog.findMany({
      where: {
        tenantId,
        resourceType,
        resourceId,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async deleteOld(
    tenantId: string,
    olderThanDays: number,
  ): Promise<{ deleted: number }> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

    const result = await this.prisma.integrationLog.deleteMany({
      where: {
        tenantId,
        createdAt: {
          lt: cutoffDate,
        },
      },
    });

    return { deleted: result.count };
  }
}
