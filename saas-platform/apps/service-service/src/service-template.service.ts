import { Injectable } from '@nestjs/common';
import { PrismaService } from '@app/shared';
import type {
  BulkImportServiceTemplatesDto,
  CreateServiceTemplateDto,
  ReorderServiceTemplatesDto,
  UpdateServiceTemplateDto,
} from '@app/shared';
import { slugifyWithLocale } from 'simply-slugy';
import { Prisma } from '@prisma/client';

@Injectable()
export class ServiceTemplateService {
  constructor(private readonly prisma: PrismaService) {}

  private generateSlug(name: string): string {
    return slugifyWithLocale(name, 'sv');
  }

  async create(tenantId: string, dto: CreateServiceTemplateDto) {
    const slug = dto.slug || this.generateSlug(dto.name);

    // Get max position
    const maxPosition = await this.prisma.serviceTemplate.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    const position = (maxPosition._max.position ?? -1) + 1;

    return this.prisma.serviceTemplate.create({
      data: {
        tenantId,
        key: dto.key,
        slug,
        name: dto.name,
        isActive: dto.isActive ?? true,
        isPrimary: dto.isPrimary ?? false,
        hasVariants: dto.hasVariants ?? false,
        position,
        description: (dto.description ?? {}) as Prisma.InputJsonValue,
        variantSchema: dto.hasVariants
          ? ((dto.variantSchema ?? Prisma.JsonNull) as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        ui: (dto.ui ?? {}) as Prisma.InputJsonValue,
        metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  }

  async findAll(tenantId: string) {
    return this.prisma.serviceTemplate.findMany({
      where: { tenantId },
      orderBy: { position: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    return this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
  }

  async findBySlug(tenantId: string, slug: string) {
    return this.prisma.serviceTemplate.findUnique({
      where: { tenantId_slug: { tenantId, slug } },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateServiceTemplateDto) {
    const existing = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new Error('Service template not found');
    }

    return this.prisma.serviceTemplate.update({
      where: { id },
      data: {
        ...(dto.key && { key: dto.key }),
        ...(dto.slug && { slug: dto.slug }),
        ...(dto.name && { name: dto.name }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.isPrimary !== undefined && { isPrimary: dto.isPrimary }),
        ...(dto.hasVariants !== undefined && { hasVariants: dto.hasVariants }),
        ...(dto.description !== undefined && {
          description: dto.description as Prisma.InputJsonValue,
        }),
        ...(dto.variantSchema !== undefined && {
          variantSchema:
            dto.variantSchema === null
              ? Prisma.JsonNull
              : (dto.variantSchema as Prisma.InputJsonValue),
        }),
        ...(dto.ui !== undefined && { ui: dto.ui as Prisma.InputJsonValue }),
        ...(dto.metadata !== undefined && {
          metadata: dto.metadata as Prisma.InputJsonValue,
        }),
      },
    });
  }

  async reorder(tenantId: string, dto: ReorderServiceTemplatesDto) {
    const totalItems = dto.templateIds.length;
    await Promise.all(
      dto.templateIds.map((id, index) =>
        this.prisma.serviceTemplate.updateMany({
          where: { id, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );
    return { success: true };
  }

  async delete(tenantId: string, id: string) {
    const existing = await this.prisma.serviceTemplate.findFirst({
      where: { id, tenantId },
    });
    if (!existing) {
      throw new Error('Service template not found');
    }

    await this.prisma.serviceTemplate.delete({
      where: { id },
    });
    return { success: true };
  }

  async bulkImport(tenantId: string, dto: BulkImportServiceTemplatesDto) {
    const results: { created: number; updated: number; errors: string[] } = {
      created: 0,
      updated: 0,
      errors: [],
    };

    // Get max position
    const maxPosition = await this.prisma.serviceTemplate.aggregate({
      where: { tenantId },
      _max: { position: true },
    });
    let nextPosition = (maxPosition._max.position ?? -1) + 1;

    for (const template of dto.templates) {
      try {
        const slug = template.slug || this.generateSlug(template.name);
        const existing = await this.prisma.serviceTemplate.findUnique({
          where: { tenantId_slug: { tenantId, slug } },
        });

        const parseJson = (str?: string | null) => {
          if (!str) return {};
          try {
            return JSON.parse(str);
          } catch {
            return {};
          }
        };

        const parseJsonOrNull = (str?: string | null) => {
          if (!str) return null;
          try {
            return JSON.parse(str);
          } catch {
            return null;
          }
        };

        const hasVariants = template.hasVariants ?? false;
        const data = {
          key: template.key,
          slug,
          name: template.name,
          isActive: template.isActive ?? true,
          isPrimary: template.isPrimary ?? false,
          hasVariants,
          description: parseJson(template.description),
          variantSchema: hasVariants
            ? parseJsonOrNull(template.variantSchema)
            : null,
          ui: parseJson(template.ui),
          metadata: parseJson(template.metadata),
        };

        if (existing) {
          await this.prisma.serviceTemplate.update({
            where: { id: existing.id },
            data,
          });
          results.updated++;
        } else {
          await this.prisma.serviceTemplate.create({
            data: { ...data, tenantId, position: nextPosition++ },
          });
          results.created++;
        }
      } catch (err) {
        results.errors.push(
          `Template "${template.name}": ${err instanceof Error ? err.message : 'Unknown error'}`,
        );
      }
    }
    return results;
  }
}
