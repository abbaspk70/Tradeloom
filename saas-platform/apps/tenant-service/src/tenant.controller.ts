import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { TenantService } from './tenant.service';
import {
  MESSAGE_PATTERNS,
} from '@app/shared';
import type {
  CreateTenantDto,
  UpdateTenantDto,
} from '@app/shared';

@Controller()
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @MessagePattern(MESSAGE_PATTERNS.TENANT_CREATE)
  create(@Payload() createTenantDto: CreateTenantDto) {
    return this.tenantService.create(createTenantDto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_FIND_ALL)
  findAll() {
    return this.tenantService.findAll();
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_FIND_ONE)
  findOne(@Payload() data: { id: string }) {
    return this.tenantService.findOne(data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG)
  findBySlug(@Payload() data: { slug: string }) {
    return this.tenantService.findBySlug(data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_UPDATE)
  update(@Payload() data: { id: string; updateTenantDto: UpdateTenantDto }) {
    return this.tenantService.update(data.id, data.updateTenantDto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_DELETE)
  remove(@Payload() data: { id: string }) {
    return this.tenantService.remove(data.id);
  }
}

