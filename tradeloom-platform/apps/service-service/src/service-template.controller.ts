import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ServiceTemplateService } from './service-template.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class ServiceTemplateController {
  constructor(
    private readonly serviceTemplateService: ServiceTemplateService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_CREATE>,
  ) {
    return this.serviceTemplateService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ALL>,
  ) {
    return this.serviceTemplateService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ONE)
  findOne(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ONE>,
  ) {
    return this.serviceTemplateService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_BY_SLUG)
  findBySlug(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_BY_SLUG>,
  ) {
    return this.serviceTemplateService.findBySlug(data.tenantId, data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_UPDATE)
  update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_UPDATE>,
  ) {
    return this.serviceTemplateService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_REORDER)
  reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_REORDER>,
  ) {
    return this.serviceTemplateService.reorder(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE)
  delete(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE>,
  ) {
    return this.serviceTemplateService.delete(
      data.tenantId,
      data.id,
      data.cascade,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE_IMPACT)
  deleteImpact(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE_IMPACT
    >,
  ) {
    return this.serviceTemplateService.deleteImpact(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_BULK_IMPORT)
  bulkImport(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_TEMPLATE_BULK_IMPORT>,
  ) {
    return this.serviceTemplateService.bulkImport(data.tenantId, data.dto);
  }
}
