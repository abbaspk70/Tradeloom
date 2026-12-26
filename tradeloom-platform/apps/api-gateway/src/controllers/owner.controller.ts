import { Controller, Get, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  MESSAGE_PATTERNS,
  OwnerShopsQuerySchema,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import type { OwnerShopsQuery } from '@app/shared';
import { Roles } from '../decorators/roles.decorator';
import { ZodQuery } from '../decorators/zod.decorator';

/**
 * Tradeloom's owner area (docs/design/billing.md § 1): what the operator (super admin)
 * manages across every shop. The only routes that read across shops; no route accepts
 * API tokens. Signups stay on /signups (SignupReviewController).
 */
@Controller('owner')
@Roles(UserRole.SUPER_ADMIN)
export class OwnerController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Get('shops')
  async shops(@ZodQuery(OwnerShopsQuerySchema) query: OwnerShopsQuery) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.OWNER_SHOP_LIST,
      query,
    );
  }
}
