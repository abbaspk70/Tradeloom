import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import {
  BillingEventsModule,
  EmailOutboxModule,
  PrismaModule,
  HealthController,
} from '@app/shared';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ApiTokenController } from './api-token.controller';
import { ApiTokenService } from './api-token.service';
import { TeamController } from './team.controller';
import { OAuthController } from './oauth.controller';
import { OAuthService } from './oauth.service';
import { TeamInviteCleanup } from './team-invite-cleanup';
import { TeamService } from './team.service';
import { MyAccountService } from './my-account.service';
import { SignupReviewController } from './signup-review.controller';
import { SignupReviewService } from './signup-review.service';
import { EmailVerificationService } from './email-verification.service';
import { DemoController } from './demo.controller';
import { DemoService } from './demo.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
    EmailOutboxModule,
    BillingEventsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        // No default (root rule 10): a known secret would let anyone sign tokens
        secret: configService.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: 900, // 15 minutes in seconds
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [
    HealthController,
    AuthController,
    ApiTokenController,
    TeamController,
    OAuthController,
    SignupReviewController,
    DemoController,
  ],
  providers: [
    EmailVerificationService,
    AuthService,
    ApiTokenService,
    TeamService,
    MyAccountService,
    TeamInviteCleanup,
    OAuthService,
    SignupReviewService,
    DemoService,
  ],
})
export class AuthModule {}
