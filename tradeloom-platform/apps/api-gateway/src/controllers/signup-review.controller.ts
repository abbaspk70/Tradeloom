import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  MESSAGE_PATTERNS,
  SERVICES,
  SetTenantFeaturesSchema,
  SignupReviewQuerySchema,
  UserRole,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  SetTenantFeaturesDto,
  SignupReviewQuery,
} from '@app/shared';
import { CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';

/**
 * Signups waiting for approval (docs/design/signup-approval.md) and each shop's plan
 * (docs/design/chatbot.md § 1): Tradeloom's operator (super admin) only, across every
 * shop. No route accepts API tokens.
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

  @Put(':tenantId/features')
  async setFeatures(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @ZodBody(SetTenantFeaturesSchema) dto: SetTenantFeaturesDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.SIGNUP_REVIEW_SET_FEATURES,
      {
        tenantId,
        reviewerId: user.userId,
        reviewerTenantId: user.tenantId,
        dto,
      },
    );
  }
}
