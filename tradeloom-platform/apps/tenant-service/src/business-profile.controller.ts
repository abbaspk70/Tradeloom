import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { BusinessProfileService } from './business-profile.service';
import { ContentGuidelinesService } from './content-guidelines.service';

@Controller()
export class BusinessProfileController {
  constructor(
    private readonly businessProfile: BusinessProfileService,
    private readonly contentGuidelines: ContentGuidelinesService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.BUSINESS_PROFILE_GET)
  find(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BUSINESS_PROFILE_GET>,
  ) {
    return this.businessProfile.find(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.BUSINESS_PROFILE_SAVE)
  save(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.BUSINESS_PROFILE_SAVE>,
  ) {
    return this.businessProfile.save(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_GUIDELINES_GET)
  findGuidelines(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_GUIDELINES_GET>,
  ) {
    return this.contentGuidelines.find(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.CONTENT_GUIDELINES_SAVE)
  saveGuidelines(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.CONTENT_GUIDELINES_SAVE>,
  ) {
    return this.contentGuidelines.save(data.tenantId, data.dto);
  }
}
