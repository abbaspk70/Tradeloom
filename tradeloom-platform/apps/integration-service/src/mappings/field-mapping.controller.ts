import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { FieldMappingService } from './field-mapping.service';

@Controller()
export class FieldMappingController {
  constructor(private readonly fieldMappingService: FieldMappingService) {}

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_CREATE)
  create(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_CREATE>,
  ) {
    return this.fieldMappingService.create(payload.tenantId, payload.data);
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL)
  findAll(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL>,
  ) {
    return this.fieldMappingService.findAllByMappingSet(
      payload.tenantId,
      payload.mappingSetId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE)
  findOne(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE>,
  ) {
    return this.fieldMappingService.findOne(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE)
  update(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE>,
  ) {
    return this.fieldMappingService.update(
      payload.tenantId,
      payload.id,
      payload.data,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_DELETE)
  delete(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_DELETE>,
  ) {
    return this.fieldMappingService.delete(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_REORDER)
  reorder(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_REORDER>,
  ) {
    return this.fieldMappingService.reorder(
      payload.tenantId,
      payload.mappingSetId,
      payload.data.fieldMappingIds,
    );
  }
}
