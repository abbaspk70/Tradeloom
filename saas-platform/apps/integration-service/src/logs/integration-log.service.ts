import { Injectable } from '@nestjs/common';
import {
  PrismaService,
} from '@app/shared';
import type {
  CreateIntegrationLogDto,
} from '@app/shared';
import { IntegrationLog, Prisma } from '@prisma/client';

@Injectable()
export class IntegrationLogService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateIntegrationLogDto): Promise<IntegrationLog> {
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

  async findAll(
    tenantId: string,
    provider?: string,
    level?: string,
    limit: number = 100,
    offset: number = 0,
  ): Promise<{ logs: IntegrationLog[]; total: number }> {
    const where = {
      tenantId,
      ...(provider && { provider }),
      ...(level && { level }),
    };

    const [logs, total] = await Promise.all([
      this.prisma.integrationLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
      }),
      this.prisma.integrationLog.count({ where }),
    ]);

    return { logs, total };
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

  async deleteOld(tenantId: string, olderThanDays: number): Promise<{ deleted: number }> {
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

