import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ServiceService } from './service.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  BulkImportServicesDto,
  CreateServiceDto,
  GenerateServiceRequestDto,
  UpdateServiceDto,
} from '@app/shared';

@Controller()
export class ServiceController {
  constructor(private readonly serviceService: ServiceService) {}

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_CREATE)
  create(@Payload() payload: { tenantId: string; dto: CreateServiceDto }) {
    return this.serviceService.create(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_ALL)
  findAll(@Payload() payload: { tenantId: string }) {
    return this.serviceService.findAll(payload.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_ONE)
  findOne(@Payload() payload: { tenantId: string; id: string }) {
    return this.serviceService.findOne(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_BY_SLUG)
  findBySlug(@Payload() payload: { tenantId: string; slug: string }) {
    return this.serviceService.findBySlug(payload.tenantId, payload.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_BY_ENTITY)
  findByEntity(@Payload() payload: { tenantId: string; entityId: string }) {
    return this.serviceService.findByEntity(payload.tenantId, payload.entityId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_BY_TEMPLATE)
  findByTemplate(
    @Payload() payload: { tenantId: string; serviceTemplateId: string },
  ) {
    return this.serviceService.findByTemplate(
      payload.tenantId,
      payload.serviceTemplateId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_UPDATE)
  update(
    @Payload() payload: { tenantId: string; id: string; dto: UpdateServiceDto },
  ) {
    return this.serviceService.update(
      payload.tenantId,
      payload.id,
      payload.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_DELETE)
  delete(@Payload() payload: { tenantId: string; id: string }) {
    return this.serviceService.delete(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_BULK_IMPORT)
  bulkImport(
    @Payload() payload: { tenantId: string; dto: BulkImportServicesDto },
  ) {
    return this.serviceService.bulkImport(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_GENERATE)
  generate(
    @Payload() payload: { tenantId: string; dto: GenerateServiceRequestDto },
  ) {
    return this.serviceService.generate(payload.tenantId, payload.dto);
  }
}
