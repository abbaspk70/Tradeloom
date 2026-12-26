import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { Response } from 'express';
import { firstValueFrom, timeout } from 'rxjs';
import {
  getErrorMessage,
  MESSAGE_PATTERNS,
  SERVICES,
  message$,
} from '@app/shared';
import type { ServiceHealth } from '@app/shared';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../decorators/public.decorator';

const PROBE_TIMEOUT_MS = 2000;

type ProbeResult = ServiceHealth | { status: 'down'; error: string };

// Probed by compose and monitors on a schedule
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly clients: Record<string, ClientProxy>;

  constructor(
    @Inject(SERVICES.TENANT) tenant: ClientProxy,
    @Inject(SERVICES.AUTH) auth: ClientProxy,
    @Inject(SERVICES.ENTITY) entity: ClientProxy,
    @Inject(SERVICES.NODE) node: ClientProxy,
    @Inject(SERVICES.IMAGE) image: ClientProxy,
    @Inject(SERVICES.SERVICE) service: ClientProxy,
    @Inject(SERVICES.INTEGRATION) integration: ClientProxy,
    @Inject(SERVICES.NOTIFICATION) notification: ClientProxy,
    @Inject(SERVICES.CHAT) chat: ClientProxy,
    @Inject(SERVICES.BILLING) billing: ClientProxy,
  ) {
    this.clients = {
      tenant,
      auth,
      entity,
      node,
      image,
      service,
      integration,
      notification,
      chat,
      billing,
    };
  }

  /**
   * GET /api/health — 200 when every service (and its database) answers,
   * 503 with per-service detail otherwise. Used by the compose healthcheck.
   */
  @Get()
  @Public()
  async check(@Res({ passthrough: true }) res: Response) {
    const entries = await Promise.all(
      Object.entries(this.clients).map(
        async ([name, client]): Promise<[string, ProbeResult]> => {
          try {
            const health = await firstValueFrom(
              message$(client, MESSAGE_PATTERNS.HEALTH_CHECK, {}).pipe(
                timeout(PROBE_TIMEOUT_MS),
              ),
            );
            return [name, health];
          } catch (error) {
            return [
              name,
              { status: 'down', error: getErrorMessage(error, 'unreachable') },
            ];
          }
        },
      ),
    );
    const services = Object.fromEntries(entries);
    const healthy = entries.every(([, result]) => result.status === 'ok');
    res.status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { status: healthy ? 'ok' : 'degraded', services };
  }
}
