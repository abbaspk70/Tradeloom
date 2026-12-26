import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { EmailOutboxModule, PrismaModule, HealthController } from '@app/shared';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ApiTokenController } from './api-token.controller';
import { ApiTokenService } from './api-token.service';
import { TeamController } from './team.controller';
import { OAuthController } from './oauth.controller';
import { OAuthService } from './oauth.service';
import { TeamService } from './team.service';
import { SignupReviewController } from './signup-review.controller';
import { SignupReviewService } from './signup-review.service';
import { OwnerShopsController } from './owner-shops.controller';
import { OwnerShopsService } from './owner-shops.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '.env.local'],
    }),
    PrismaModule,
    EmailOutboxModule,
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
    OwnerShopsController,
  ],
  providers: [
    AuthService,
    ApiTokenService,
    TeamService,
    OAuthService,
    SignupReviewService,
    OwnerShopsService,
  ],
})
export class AuthModule {}
