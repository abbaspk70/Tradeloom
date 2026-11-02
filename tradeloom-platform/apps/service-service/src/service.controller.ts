import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ServiceService } from './service.service';
import { ServiceImportService } from './service-import.service';
import { ServiceGenerationService } from './service-generation.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class ServiceController {
  constructor(
    private readonly serviceService: ServiceService,
    private readonly serviceImportService: ServiceImportService,
    private readonly serviceGeneration: ServiceGenerationService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_CREATE)
  create(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_CREATE>,
  ) {
    return this.serviceService.create(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_ALL)
  findAll(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_FIND_ALL>,
  ) {
    const { tenantId, ...query } = payload;
    return this.serviceService.findPage(tenantId, query);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_ONE)
  findOne(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_FIND_ONE>,
  ) {
    return this.serviceService.findOne(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_BY_SLUG)
  findBySlug(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_FIND_BY_SLUG>,
  ) {
    return this.serviceService.findBySlug(payload.tenantId, payload.slug);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_BY_ENTITY)
  findByEntity(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_FIND_BY_ENTITY>,
  ) {
    return this.serviceService.findByEntity(payload.tenantId, payload.entityId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_FIND_BY_TEMPLATE)
  findByTemplate(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_FIND_BY_TEMPLATE>,
  ) {
    return this.serviceService.findByTemplate(
      payload.tenantId,
      payload.serviceTemplateId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_UPDATE)
  update(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_UPDATE>,
  ) {
    return this.serviceService.update(
      payload.tenantId,
      payload.id,
      payload.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_DELETE)
  delete(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_DELETE>,
  ) {
    return this.serviceService.delete(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_BULK_IMPORT)
  bulkImport(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_BULK_IMPORT>,
  ) {
    return this.serviceImportService.bulkImport(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_BULK_UPDATE)
  bulkUpdate(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_BULK_UPDATE>,
  ) {
    return this.serviceService.bulkUpdate(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_GENERATE)
  generate(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_GENERATE>,
  ) {
    return this.serviceGeneration.generate(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_RENAME_PREVIEW)
  renamePreview(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_RENAME_PREVIEW>,
  ) {
    return this.serviceGeneration.renamePreview(payload.tenantId, payload.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_RENAME)
  rename(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_RENAME>,
  ) {
    return this.serviceGeneration.rename(payload.tenantId, payload.dto);
  }
}
