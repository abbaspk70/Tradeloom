import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { AuthService } from './auth.service';
import { EmailVerificationService } from './email-verification.service';
import { MyAccountService } from './my-account.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly verification: EmailVerificationService,
    private readonly myAccount: MyAccountService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.AUTH_VERIFY_EMAIL)
  verifyEmail(
    @Payload() dto: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_VERIFY_EMAIL>,
  ) {
    return this.verification.verify(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_RESEND_VERIFICATION)
  resendVerification(
    @Payload()
    dto: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_RESEND_VERIFICATION>,
  ) {
    return this.verification.resend(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_LOGIN)
  login(
    @Payload() loginDto: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_LOGIN>,
  ) {
    return this.authService.login(loginDto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_SIGNUP)
  signup(
    @Payload() signupDto: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_SIGNUP>,
  ) {
    return this.authService.signup(signupDto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN)
  validateToken(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_VALIDATE_TOKEN>,
  ) {
    return this.authService.validateToken(data.token);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_REFRESH_TOKEN)
  refreshToken(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_REFRESH_TOKEN>,
  ) {
    return this.authService.refreshToken(data.refreshToken);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_GET_USER)
  getUser(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_GET_USER>,
  ) {
    return this.authService.getUser(data.userId, data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_FORGOT_PASSWORD)
  forgotPassword(
    @Payload()
    dto: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_FORGOT_PASSWORD>,
  ) {
    return this.authService.forgotPassword(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_RESET_PASSWORD)
  resetPassword(
    @Payload() dto: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_RESET_PASSWORD>,
  ) {
    return this.authService.resetPassword(dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_UPDATE_PROFILE)
  updateProfile(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_UPDATE_PROFILE>,
  ) {
    return this.authService.updateProfile(data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_CHANGE_PASSWORD)
  changePassword(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_CHANGE_PASSWORD>,
  ) {
    return this.authService.changePassword(data.userId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_MY_DATA)
  myData(
    @Payload() data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_MY_DATA>,
  ) {
    return this.myAccount.exportData(data.tenantId, data.userId);
  }

  @MessagePattern(MESSAGE_PATTERNS.AUTH_DELETE_ACCOUNT)
  deleteAccount(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.AUTH_DELETE_ACCOUNT>,
  ) {
    return this.myAccount.deleteAccount(data.tenantId, data.userId, data.dto);
  }
}
