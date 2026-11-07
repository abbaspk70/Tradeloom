import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { MappingSetService } from './mapping-set.service';
import { MappingPreviewService } from './mapping-preview.service';

@Controller()
export class MappingSetController {
  constructor(
    private readonly mappingSetService: MappingSetService,
    private readonly mappingPreview: MappingPreviewService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.MAPPING_SET_CREATE)
  async create(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.MAPPING_SET_CREATE>,
  ) {
    return this.mappingSetService.create(payload.tenantId, payload.data);
  }

  @MessagePattern(MESSAGE_PATTERNS.MAPPING_SET_FIND_ALL)
  async findAll(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.MAPPING_SET_FIND_ALL>,
  ) {
    return this.mappingSetService.findAll(payload.tenantId, payload.provider);
  }

  @MessagePattern(MESSAGE_PATTERNS.MAPPING_SET_FIND_ONE)
  async findOne(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.MAPPING_SET_FIND_ONE>,
  ) {
    return this.mappingSetService.findOne(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.MAPPING_SET_UPDATE)
  async update(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.MAPPING_SET_UPDATE>,
  ) {
    return this.mappingSetService.update(
      payload.tenantId,
      payload.id,
      payload.data,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.MAPPING_SET_DELETE)
  async delete(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.MAPPING_SET_DELETE>,
  ) {
    return this.mappingSetService.delete(payload.tenantId, payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.MAPPING_SET_PREVIEW)
  async preview(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.MAPPING_SET_PREVIEW>,
  ) {
    return this.mappingPreview.preview(payload.tenantId, payload.data);
  }
}
