import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  CreateExternalConnectionDto,
  UpdateExternalConnectionDto,
} from '@app/shared';
import { ExternalConnection, Prisma } from '@prisma/client';

@Injectable()
export class ExternalConnectionService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    tenantId: string,
    dto: CreateExternalConnectionDto,
  ): Promise<ExternalConnection> {
    // Check if connection for this provider already exists
    const existing = await this.prisma.externalConnection.findUnique({
      where: {
        tenantId_provider: {
          tenantId,
          provider: dto.provider,
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        `External connection for provider '${dto.provider}' already exists`,
      );
    }

    return this.prisma.externalConnection.create({
      data: {
        tenantId,
        provider: dto.provider,
        name: dto.name,
        credentials: dto.credentials as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async findAll(tenantId: string): Promise<ExternalConnection[]> {
    return this.prisma.externalConnection.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string): Promise<ExternalConnection> {
    const connection = await this.prisma.externalConnection.findFirst({
      where: { id, tenantId },
    });

    if (!connection) {
      throw new NotFoundException(
        `External connection with ID '${id}' not found`,
      );
    }

    return connection;
  }

  async findByProvider(
    tenantId: string,
    provider: string,
  ): Promise<ExternalConnection | null> {
    return this.prisma.externalConnection.findUnique({
      where: {
        tenantId_provider: {
          tenantId,
          provider,
        },
      },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateExternalConnectionDto,
  ): Promise<ExternalConnection> {
    await this.findOne(tenantId, id);

    const { credentials, ...rest } = dto;

    return this.prisma.externalConnection.update({
      where: { id },
      data: {
        ...rest,
        ...(credentials !== undefined && {
          credentials: credentials as Prisma.InputJsonValue,
        }),
      },
    });
  }

  async remove(tenantId: string, id: string): Promise<{ deleted: boolean }> {
    await this.findOne(tenantId, id);

    await this.prisma.externalConnection.delete({
      where: { id },
    });

    return { deleted: true };
  }
}
