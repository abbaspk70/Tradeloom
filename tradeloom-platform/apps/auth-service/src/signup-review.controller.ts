import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { SignupReviewService } from './signup-review.service';

// Signups waiting for approval (SignupReviewService); super admins only, at the gateway
@Controller()
export class SignupReviewController {
  constructor(private readonly signups: SignupReviewService) {}

  @MessagePattern(MESSAGE_PATTERNS.SIGNUP_REVIEW_LIST)
  list(
    @Payload()
    query: MessagePayload<typeof MESSAGE_PATTERNS.SIGNUP_REVIEW_LIST>,
  ) {
    return this.signups.list(query);
  }

  @MessagePattern(MESSAGE_PATTERNS.SIGNUP_REVIEW_APPROVE)
  approve(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SIGNUP_REVIEW_APPROVE>,
  ) {
    return this.signups.approve(data.tenantId, data);
  }

  @MessagePattern(MESSAGE_PATTERNS.SIGNUP_REVIEW_REJECT)
  reject(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SIGNUP_REVIEW_REJECT>,
  ) {
    return this.signups.reject(data.tenantId, data);
  }

  @MessagePattern(MESSAGE_PATTERNS.SIGNUP_REVIEW_SET_FEATURES)
  setFeatures(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SIGNUP_REVIEW_SET_FEATURES>,
  ) {
    return this.signups.setFeatures(data.tenantId, data, data.dto);
  }
}
