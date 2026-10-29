import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { TenantService } from './tenant.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class TenantController {
  constructor(private readonly tenantService: TenantService) {}

  @MessagePattern(MESSAGE_PATTERNS.TENANT_CREATE)
  create(
    @Payload()
    createTenantDto: MessagePayload<typeof MESSAGE_PATTERNS.TENANT_CREATE>,
  ) {
    return this.tenantService.create(createTenantDto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_FIND_ALL)
  findAll() {
    return this.tenantService.findAll();
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_FIND_ONE)
  findOne(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TENANT_FIND_ONE>,
  ) {
    return this.tenantService.findOne(data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG)
  findBySlug(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.TENANT_FIND_BY_SLUG>,
  ) {
    return this.tenantService.findBySlug(data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_UPDATE)
  update(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TENANT_UPDATE>,
  ) {
    return this.tenantService.update(data.id, data.updateTenantDto);
  }

  @MessagePattern(MESSAGE_PATTERNS.TENANT_DELETE)
  remove(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.TENANT_DELETE>,
  ) {
    return this.tenantService.remove(data.id);
  }
}
