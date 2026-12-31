import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { OperatorProfileService } from './operator-profile.service';

@Controller()
export class OperatorProfileController {
  constructor(private readonly profile: OperatorProfileService) {}

  @MessagePattern(MESSAGE_PATTERNS.OPERATOR_PROFILE_GET)
  get() {
    return this.profile.get();
  }

  @MessagePattern(MESSAGE_PATTERNS.OPERATOR_PROFILE_SAVE)
  save(
    @Payload()
    dto: MessagePayload<typeof MESSAGE_PATTERNS.OPERATOR_PROFILE_SAVE>,
  ) {
    return this.profile.save(dto);
  }
}
