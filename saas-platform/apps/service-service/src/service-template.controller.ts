import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ServiceTemplateService } from './service-template.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  BulkImportServiceTemplatesDto,
  CreateServiceTemplateDto,
  ReorderServiceTemplatesDto,
  UpdateServiceTemplateDto,
} from '@app/shared';

@Controller()
export class ServiceTemplateController {
  constructor(
    private readonly serviceTemplateService: ServiceTemplateService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_CREATE)
  create(@Payload() data: { tenantId: string; dto: CreateServiceTemplateDto }) {
    return this.serviceTemplateService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ALL)
  findAll(@Payload() data: { tenantId: string }) {
    return this.serviceTemplateService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.serviceTemplateService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_FIND_BY_SLUG)
  findBySlug(@Payload() data: { tenantId: string; slug: string }) {
    return this.serviceTemplateService.findBySlug(data.tenantId, data.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_UPDATE)
  update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateServiceTemplateDto;
    },
  ) {
    return this.serviceTemplateService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_REORDER)
  reorder(
    @Payload() data: { tenantId: string; dto: ReorderServiceTemplatesDto },
  ) {
    return this.serviceTemplateService.reorder(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_DELETE)
  delete(@Payload() data: { tenantId: string; id: string }) {
    return this.serviceTemplateService.delete(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_TEMPLATE_BULK_IMPORT)
  bulkImport(
    @Payload() data: { tenantId: string; dto: BulkImportServiceTemplatesDto },
  ) {
    return this.serviceTemplateService.bulkImport(data.tenantId, data.dto);
  }
}
