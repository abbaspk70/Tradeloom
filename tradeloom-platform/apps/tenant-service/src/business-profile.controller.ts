import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { BusinessProfileService } from './business-profile.service';

@Controller()
export class BusinessProfileController {
  constructor(private readonly businessProfile: BusinessProfileService) {}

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
}
