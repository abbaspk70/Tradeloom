import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { CustomFieldService } from './custom-field.service';

@Controller()
export class CustomFieldController {
  constructor(private readonly customFieldService: CustomFieldService) {}

  @MessagePattern(MESSAGE_PATTERNS.CUSTOM_FIELD_CREATE)
  create(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CUSTOM_FIELD_CREATE>,
  ) {
    return this.customFieldService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CUSTOM_FIELD_FIND_ALL)
  findAll(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CUSTOM_FIELD_FIND_ALL>,
  ) {
    return this.customFieldService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CUSTOM_FIELD_UPDATE)
  update(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CUSTOM_FIELD_UPDATE>,
  ) {
    return this.customFieldService.update(data.tenantId, data.id, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CUSTOM_FIELD_REORDER)
  reorder(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CUSTOM_FIELD_REORDER>,
  ) {
    return this.customFieldService.reorder(data.tenantId, data.ids);
  }

  @MessagePattern(MESSAGE_PATTERNS.CUSTOM_FIELD_USAGE)
  usage(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CUSTOM_FIELD_USAGE>,
  ) {
    return this.customFieldService.usage(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.CUSTOM_FIELD_DELETE)
  delete(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CUSTOM_FIELD_DELETE>,
  ) {
    return this.customFieldService.delete(data.tenantId, data.id, data.cascade);
  }
}
