import { Injectable, Logger } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { hashToken } from './token-hash';
import { PrismaService, UserRole as SharedUserRole } from '@app/shared';
import type {
  ChangePasswordDto,
  ForgotPasswordDto,
  JwtPayload,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
  TokenResponseDto,
  UpdateProfileDto,
} from '@app/shared';
import { User, UserRole, Prisma } from '@prisma/client';

// Helper functions to throw RPC exceptions with status codes
const throwUnauthorized = (message: string): never => {
  throw new RpcException({ status: 401, message });
};

const throwConflict = (message: string): never => {
  throw new RpcException({ status: 409, message });
};

const throwNotFound = (message: string): never => {
  throw new RpcException({ status: 404, message });
};

const throwBadRequest = (message: string): never => {
  throw new RpcException({ status: 400, message });
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // Combined signup: creates tenant + owner user in one transaction
  async signup(signupDto: SignupDto): Promise<TokenResponseDto> {
    // Check if email already exists (globally unique in 1:1 model)
    const existingUser = await this.prisma.user.findFirst({
      where: { email: signupDto.email },
    });

    if (existingUser) {
      throwConflict('User with this email already exists');
    }

    // Check if slug already exists
    const existingTenant = await this.prisma.tenant.findUnique({
      where: { slug: signupDto.companySlug },
    });

    if (existingTenant) {
      throwConflict(`Company slug '${signupDto.companySlug}' already taken`);
    }

    const hashedPassword = await bcrypt.hash(signupDto.password, 10);

    // Create tenant and user in a transaction
    const result = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: signupDto.companyName,
          slug: signupDto.companySlug,
          domain: signupDto.domain,
          settings: (signupDto.settings as Prisma.InputJsonValue) || {},
        },
      });

      const user = await tx.user.create({
        data: {
          email: signupDto.email,
          password: hashedPassword,
          firstName: signupDto.firstName,
          lastName: signupDto.lastName,
          tenantId: tenant.id,
          role: UserRole.TENANT_ADMIN, // Owner is always TENANT_ADMIN
        },
      });

      return { tenant, user };
    });

    return this.generateTokens(result.user);
  }

  async login(loginDto: LoginDto): Promise<TokenResponseDto> {
    // In 1:1 model, email is globally unique - no need for tenant ID
    const user = await this.prisma.user.findFirst({
      where: { email: loginDto.email },
    });

    if (!user) {
      return throwUnauthorized('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.password,
    );
    if (!isPasswordValid) {
      return throwUnauthorized('Invalid credentials');
    }

    if (!user.isActive) {
      return throwUnauthorized('User account is deactivated');
    }

    return this.generateTokens(user);
  }

  async validateToken(token: string): Promise<JwtPayload | null> {
    try {
      const payload = this.jwtService.verify<JwtPayload>(token);
      return payload;
    } catch {
      return null;
    }
  }

  async refreshToken(refreshTokenValue: string): Promise<TokenResponseDto> {
    const refreshToken = await this.prisma.refreshToken.findUnique({
      where: { token: hashToken(refreshTokenValue) },
      include: { user: true },
    });

    if (!refreshToken) {
      return throwUnauthorized('Invalid refresh token');
    }

    if (refreshToken.expiresAt < new Date()) {
      // Delete expired token
      await this.prisma.refreshToken.delete({ where: { id: refreshToken.id } });
      return throwUnauthorized('Refresh token expired');
    }

    if (!refreshToken.user.isActive) {
      return throwUnauthorized('User account is deactivated');
    }

    // Delete old refresh token
    await this.prisma.refreshToken.delete({ where: { id: refreshToken.id } });

    return this.generateTokens(refreshToken.user);
  }

  async getUser(
    userId: string,
    tenantId: string,
  ): Promise<Omit<User, 'password'>> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
    });

    if (!user) {
      return throwNotFound('User not found');
    }

    const { password, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  // Password Reset: Generate reset token
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // Always return success message to prevent email enumeration
    if (!user) {
      return {
        message:
          'If an account exists with this email, a reset link will be sent',
      };
    }

    // Invalidate any existing reset tokens
    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, used: false },
      data: { used: true },
    });

    // Create new reset token (expires in 1 hour)
    const resetToken = uuidv4();
    await this.prisma.passwordResetToken.create({
      data: {
        token: hashToken(resetToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      },
    });

    // The token must only reach the account owner (by email). Returning it in the
    // response let anyone reset any account knowing just the email address.
    // TODO: send it with an email service (e.g. SendGrid, Mailgun).
    if (process.env.NODE_ENV !== 'production') {
      this.logger.warn(
        `Password reset token for user ${user.id} (development only, not sent by email): ${resetToken}`,
      );
    }
    return {
      message:
        'If an account exists with this email, a reset link will be sent',
    };
  }

  // Password Reset: Verify token and set new password
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token: hashToken(dto.token) },
      include: { user: true },
    });

    if (!resetToken) {
      return throwBadRequest('Invalid or expired reset token');
    }

    if (resetToken.used) {
      return throwBadRequest('Reset token has already been used');
    }

    if (resetToken.expiresAt < new Date()) {
      return throwBadRequest('Reset token has expired');
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

    // Update password and mark token as used
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { password: hashedPassword },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { used: true },
      }),
      // Invalidate all refresh tokens for security
      this.prisma.refreshToken.deleteMany({
        where: { userId: resetToken.userId },
      }),
    ]);

    return { message: 'Password has been reset successfully' };
  }

  // Profile Update
  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<Omit<User, 'password'>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return throwNotFound('User not found');
    }

    // If email is being changed, check for conflicts
    if (dto.email && dto.email !== user.email) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });

      if (existingUser) {
        throwConflict('Email is already in use');
      }
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.firstName && { firstName: dto.firstName }),
        ...(dto.lastName && { lastName: dto.lastName }),
        ...(dto.email && { email: dto.email }),
      },
    });

    const { password, ...userWithoutPassword } = updatedUser;
    return userWithoutPassword;
  }

  // Change Password (requires current password)
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return throwNotFound('User not found');
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      dto.currentPassword,
      user.password,
    );
    if (!isCurrentPasswordValid) {
      throwUnauthorized('Current password is incorrect');
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, 10);

    await this.prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });

    // Invalidate all refresh tokens for security
    await this.prisma.refreshToken.deleteMany({
      where: { userId: user.id },
    });

    return { message: 'Password changed successfully' };
  }

  private async generateTokens(user: User): Promise<TokenResponseDto> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tenantId: user.tenantId,
      // Prisma enum values (TENANT_ADMIN) are the shared enum's keys; its values (tenant_admin) are what @Roles checks
      role: SharedUserRole[user.role],
    };

    const accessToken = this.jwtService.sign(payload);
    const refreshTokenValue = uuidv4();

    // Store refresh token in database (expires in 7 days)
    await this.prisma.refreshToken.create({
      data: {
        token: hashToken(refreshTokenValue),
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      expiresIn: 900, // 15 minutes in seconds
    };
  }
}
