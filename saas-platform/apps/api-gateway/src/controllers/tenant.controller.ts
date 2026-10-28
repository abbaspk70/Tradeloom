import { Controller, Get, Post, Put, Delete, Body, Param, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { SERVICES, MESSAGE_PATTERNS, CreateTenantDto, UpdateTenantDto, UserRole } from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';

@Controller('tenants')
export class TenantController {
  constructor(
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  @Post()
  @Public() // Allow public tenant creation for self-service signup
  async create(@Body() createTenantDto: CreateTenantDto) {
    return firstValueFrom(
      this.tenantClient.send(MESSAGE_PATTERNS.TENANT_CREATE, createTenantDto),
    );
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  async findAll() {
    return firstValueFrom(
      this.tenantClient.send(MESSAGE_PATTERNS.TENANT_FIND_ALL, {}),
    );
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async findOne(@Param('id') id: string) {
    return firstValueFrom(
      this.tenantClient.send(MESSAGE_PATTERNS.TENANT_FIND_ONE, { id }),
    );
  }

  @Get('slug/:slug')
  @Public()
  async findBySlug(@Param('slug') slug: string) {
    return firstValueFrom(
      this.tenantClient.send(MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG, { slug }),
    );
  }

  @Put(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.TENANT_ADMIN)
  async update(@Param('id') id: string, @Body() updateTenantDto: UpdateTenantDto) {
    return firstValueFrom(
      this.tenantClient.send(MESSAGE_PATTERNS.TENANT_UPDATE, { id, updateTenantDto }),
    );
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN)
  async remove(@Param('id') id: string) {
    return firstValueFrom(
      this.tenantClient.send(MESSAGE_PATTERNS.TENANT_DELETE, { id }),
    );
  }
}

