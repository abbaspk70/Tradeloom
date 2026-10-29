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
import {
  ChangePasswordSchema,
  ForgotPasswordSchema,
  LoginSchema,
  MESSAGE_PATTERNS,
  RefreshTokenSchema,
  ResetPasswordSchema,
  SERVICES,
  SignupSchema,
  UpdateProfileSchema,
  sendMessage,
} from '@app/shared';
import type {
  AuthenticatedUser,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  ResetPasswordDto,
  SignupDto,
  UpdateProfileDto,
} from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import { ZodBody } from '../decorators/zod.decorator';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  @Public()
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
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@ZodBody(LoginSchema) loginDto: LoginDto) {
    // Email is globally unique - no tenant ID needed
    return sendMessage(this.authClient, MESSAGE_PATTERNS.AUTH_LOGIN, loginDto);
  }

  @Public()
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
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@ZodBody(ResetPasswordSchema) dto: ResetPasswordDto) {
    return sendMessage(
      this.authClient,
      MESSAGE_PATTERNS.AUTH_RESET_PASSWORD,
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
}
