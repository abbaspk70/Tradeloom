import { Controller, Optional } from '@nestjs/common';
import { MessagePattern } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '../constants';
import { PrismaService } from '../prisma/prisma.service';

export interface ServiceHealth {
  status: 'ok';
  db?: 'connected';
}

/**
 * Answers the gateway's health probe. Services with a database also run
 * `SELECT 1`; a failure propagates as an error, which the gateway reports.
 */
@Controller()
export class HealthController {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  @MessagePattern(MESSAGE_PATTERNS.HEALTH_CHECK)
  async check(): Promise<ServiceHealth> {
    if (!this.prisma) {
      return { status: 'ok' };
    }
    await this.prisma.$queryRaw`SELECT 1`;
    return { status: 'ok', db: 'connected' };
  }
}
