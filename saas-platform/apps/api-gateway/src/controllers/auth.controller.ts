import {
  Controller,
  Post,
  Inject,
  HttpCode,
  HttpStatus,
  Get,
  Put,
  HttpException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom, catchError, throwError } from 'rxjs';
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

// Helper to convert microservice errors to HTTP exceptions
function handleMicroserviceError(error: unknown): never {
  // Handle RpcException format { status: number, message: string }
  const rpcError = (
    typeof error === 'object' && error !== null ? error : {}
  ) as {
    status?: number;
    statusCode?: number;
    message?: string;
  };
  const status = rpcError.status || rpcError.statusCode;
  const message = rpcError.message || 'An error occurred';

  if (status === 401) {
    throw new UnauthorizedException(message);
  }
  if (status === 400) {
    throw new BadRequestException(message);
  }
  if (status === 404) {
    throw new NotFoundException(message);
  }
  if (status === 409) {
    throw new HttpException(message, 409);
  }
  if (status) {
    throw new HttpException(message, status);
  }

  // Fallback for unhandled errors
  console.error('Unhandled microservice error:', error);
  throw new InternalServerErrorException(message);
}

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(SERVICES.AUTH) private readonly authClient: ClientProxy,
  ) {}

  private sendToAuth<T>(pattern: string, data: unknown): Promise<T> {
    return firstValueFrom(
      this.authClient
        .send<T>(pattern, data)
        .pipe(catchError((error) => throwError(() => error))),
    ).catch(handleMicroserviceError);
  }

  @Public()
  @Post('signup')
  async signup(@ZodBody(SignupSchema) signupDto: SignupDto) {
    // Creates both tenant and owner user in one call
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_SIGNUP, signupDto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@ZodBody(LoginSchema) loginDto: LoginDto) {
    // Email is globally unique - no tenant ID needed
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_LOGIN, loginDto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refreshToken(
    @ZodBody(RefreshTokenSchema) refreshTokenDto: RefreshTokenDto,
  ) {
    return this.sendToAuth(
      MESSAGE_PATTERNS.AUTH_REFRESH_TOKEN,
      refreshTokenDto,
    );
  }

  @Get('me')
  async getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_GET_USER, {
      userId: user.userId,
      tenantId: user.tenantId,
    });
  }

  // Password Reset Endpoints
  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@ZodBody(ForgotPasswordSchema) dto: ForgotPasswordDto) {
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_FORGOT_PASSWORD, dto);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@ZodBody(ResetPasswordSchema) dto: ResetPasswordDto) {
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_RESET_PASSWORD, dto);
  }

  // Profile Management Endpoints
  @Put('profile')
  async updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @ZodBody(UpdateProfileSchema) dto: UpdateProfileDto,
  ) {
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_UPDATE_PROFILE, {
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
    return this.sendToAuth(MESSAGE_PATTERNS.AUTH_CHANGE_PASSWORD, {
      userId: user.userId,
      dto,
    });
  }
}
