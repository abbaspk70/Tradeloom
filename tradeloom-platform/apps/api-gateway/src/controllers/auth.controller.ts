import {
  Controller,
  Post,
  Inject,
  HttpCode,
  HttpStatus,
  Get,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Throttle } from '@nestjs/throttler';
import {
  ChangePasswordSchema,
  DeleteAccountSchema,
  ForgotPasswordSchema,
  LoginSchema,
  MESSAGE_PATTERNS,
  RefreshTokenSchema,
  ResendVerificationSchema,
  ResetPasswordSchema,
  SERVICES,
  SignupSchema,
  UpdateProfileSchema,
  VerifyEmailSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChangePasswordDto,
  DeleteAccountDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  ResendVerificationDto,
  ResetPasswordDto,
  SignupDto,
  UpdateProfileDto,
  VerifyEmailDto,
} from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import {
  PASSWORD_THROTTLE,
  REFRESH_THROTTLE,
  SIGNUP_THROTTLE,
} from '../throttle';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Public()
  @Throttle(SIGNUP_THROTTLE)
  @Post('signup')
  async signup(@ZodBody(SignupSchema) signupDto: SignupDto) {
    // Creates both tenant and owner user in one call
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_SIGNUP,
      signupDto,
    );
  }

  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@ZodBody(LoginSchema) loginDto: LoginDto) {
    // Email is globally unique - no tenant ID needed
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_LOGIN, loginDto);
  }

  @Public()
  @Throttle(REFRESH_THROTTLE)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refreshToken(
    @ZodBody(RefreshTokenSchema) refreshTokenDto: RefreshTokenDto,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_REFRESH_TOKEN,
      refreshTokenDto,
    );
  }

  @Get('me')
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_GET_USER, {
      userId: user.userId,
      tenantId: user.tenantId,
    });
  }

  // Password Reset Endpoints
  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@ZodBody(ForgotPasswordSchema) dto: ForgotPasswordDto) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_FORGOT_PASSWORD,
      dto,
    );
  }

  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@ZodBody(ResetPasswordSchema) dto: ResetPasswordDto) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_RESET_PASSWORD,
      dto,
    );
  }

  // Email confirmation (docs/design/onboarding.md OB1): public, a waiting owner cannot sign in
  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@ZodBody(VerifyEmailSchema) dto: VerifyEmailDto) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_VERIFY_EMAIL,
      dto,
    );
  }

  @Public()
  @Throttle(PASSWORD_THROTTLE)
  @Post('verify-email/resend')
  @HttpCode(HttpStatus.OK)
  async resendVerification(
    @ZodBody(ResendVerificationSchema) dto: ResendVerificationDto,
  ) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_RESEND_VERIFICATION,
      dto,
    );
  }

  // Profile Management Endpoints
  @Put('profile')
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(UpdateProfileSchema) dto: UpdateProfileDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_UPDATE_PROFILE, {
      userId: user.userId,
      dto,
    });
  }

  @Throttle(PASSWORD_THROTTLE)
  @Put('password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(ChangePasswordSchema) dto: ChangePasswordDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_CHANGE_PASSWORD, {
      userId: user.userId,
      dto,
    });
  }

  // A person's own data (docs/design/personal-data.md → A person's own data). Not open to API
  // tokens (no @ApiTokenScopes): only the person, signed in
  @Get('me/data')
  async myData(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_MY_DATA, {
      tenantId: user.tenantId,
      userId: user.userId,
    });
  }

  @Throttle(PASSWORD_THROTTLE)
  @Post('me/delete')
  @HttpCode(HttpStatus.OK)
  async deleteAccount(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(DeleteAccountSchema) dto: DeleteAccountDto,
  ) {
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_DELETE_ACCOUNT, {
      tenantId: user.tenantId,
      userId: user.userId,
      dto,
    });
  }
}
