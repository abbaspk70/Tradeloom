import { Controller, Get, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { MESSAGE_PATTERNS, SERVICES, sendMessage } from '@app/shared';
import { Public } from '../decorators/public.decorator';

/**
 * GET /plans (public): the plans new shops can choose, with their current prices, for
 * the signup page (docs/design/billing.md § 2, § 7). billing-service.
 */
@Controller('plans')
export class PlanController {
  constructor(
    @Inject(SERVICES.BILLING) private readonly billingClient: ClientProxy,
  ) {}

  @Get()
  @Public()
  async offered() {
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.PLAN_LIST_OFFERED,
      {},
    );
  }
}
