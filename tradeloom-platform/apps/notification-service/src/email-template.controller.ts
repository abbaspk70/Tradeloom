import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { EmailTemplateService } from './email-template.service';

@Controller()
export class EmailTemplateController {
  constructor(private readonly templates: EmailTemplateService) {}

  @MessagePattern(MESSAGE_PATTERNS.EMAIL_TEMPLATE_LIST)
  list(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EMAIL_TEMPLATE_LIST>,
  ) {
    return this.templates.list(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.EMAIL_TEMPLATE_SAVE)
  save(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EMAIL_TEMPLATE_SAVE>,
  ) {
    return this.templates.save(data.tenantId, data.kind, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.EMAIL_TEMPLATE_RESET)
  reset(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EMAIL_TEMPLATE_RESET>,
  ) {
    return this.templates.reset(data.tenantId, data.kind);
  }

  @MessagePattern(MESSAGE_PATTERNS.EMAIL_TEMPLATE_PREVIEW)
  preview(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.EMAIL_TEMPLATE_PREVIEW>,
  ) {
    return this.templates.preview(data.tenantId, data.kind, data.dto);
  }
}
