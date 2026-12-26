import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  MESSAGE_PATTERNS,
  SERVICES,
  SignupReviewQuerySchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type { AuthenticatedUser, SignupReviewQuery } from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodQuery } from '../decorators/zod.decorator';

/**
 * Signups waiting for approval (docs/design/signup-approval.md): Tradeloom's operator
 * (super admin) only, across every shop. No route accepts API tokens. A shop's plan is
 * changed in the owner area (PUT /owner/shops/:tenantId/plan, billing-service).
 */
@Controller('signups')
@Roles(UserRole.SUPER_ADMIN)
export class SignupReviewController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Get()
  async list(@ZodQuery(SignupReviewQuerySchema) query: SignupReviewQuery) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.SIGNUP_REVIEW_LIST,
      query,
    );
  }

  @Post(':tenantId/approve')
  @HttpCode(HttpStatus.OK)
  async approve(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.SIGNUP_REVIEW_APPROVE,
      {
        tenantId,
        reviewerId: user.userId,
        reviewerTenantId: user.tenantId,
      },
    );
  }

  @Post(':tenantId/reject')
  @HttpCode(HttpStatus.OK)
  async reject(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.SIGNUP_REVIEW_REJECT, {
      tenantId,
      reviewerId: user.userId,
      reviewerTenantId: user.tenantId,
    });
  }
}
