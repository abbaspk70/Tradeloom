import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ServiceService } from './service.service';
import { ServiceImportService } from './service-import.service';
import { ServiceGenerationService } from './service-generation.service';
import { ServiceCoverageService } from './service-coverage.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class ServiceController {
  constructor(
    private readonly serviceService: ServiceService,
    private readonly serviceImportService: ServiceImportService,
    private readonly serviceGeneration: ServiceGenerationService,
    private readonly coverage: ServiceCoverageService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_COVERAGE)
  coverageSummary(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_COVERAGE>,
  ) {
    return this.coverage.summary(payload.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.SERVICE_COVERAGE_ENTITIES)
  coverageEntities(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.SERVICE_COVERAGE_ENTITIES>,
  ) {
    const { tenantId, ...query } = payload;
    return this.coverage.entities(tenantId, query);
  }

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
