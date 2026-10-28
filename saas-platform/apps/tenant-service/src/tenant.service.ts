import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService, capped, MAX_LIST_RESULTS } from '@app/shared';
import type { CreateTenantDto, UpdateTenantDto } from '@app/shared';
import { Tenant, Prisma } from '@prisma/client';

@Injectable()
export class TenantService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createTenantDto: CreateTenantDto): Promise<Tenant> {
    // Check if slug already exists
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: createTenantDto.slug },
    });

    if (existingTenant) {
      throw new ConflictException(
        `Tenant with slug '${createTenantDto.slug}' already exists`,
      );
    }

    return this.prisma.tenant.create({
      data: {
        name: createTenantDto.name,
        slug: createTenantDto.slug,
        domain: createTenantDto.domain,
        settings: (createTenantDto.settings as Prisma.InputJsonValue) || {},
      },
    });
  }

  async findAll(): Promise<Tenant[]> {
    return capped(
      await this.prisma.tenant.findMany({
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'tenant.findAll',
    );
  }

  async findOne(id: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant with ID '${id}' not found`);
    }

    return tenant;
  }

  async findBySlug(slug: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug },
    });

    if (!tenant) {
      throw new NotFoundException(`Tenant with slug '${slug}' not found`);
    }

    return tenant;
  }

  async update(id: string, updateTenantDto: UpdateTenantDto): Promise<Tenant> {
    // Check if tenant exists
    await this.findOne(id);

    const { settings, ...rest } = updateTenantDto;

    return this.prisma.tenant.update({
      where: { id },
      data: {
        ...rest,
        ...(settings !== undefined && {
          settings: settings as Prisma.InputJsonValue,
        }),
      },
    });
  }

  async remove(id: string): Promise<{ deleted: boolean }> {
    // Check if tenant exists
    await this.findOne(id);

    await this.prisma.tenant.delete({
      where: { id },
    });

    return { deleted: true };
  }
}
