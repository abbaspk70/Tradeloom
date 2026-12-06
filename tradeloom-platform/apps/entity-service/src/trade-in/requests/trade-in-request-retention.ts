import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { getErrorMessage, getErrorStack } from '@app/shared';
import { TradeInRequestService } from './trade-in-request.service';

const EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_RUN_MS = 60 * 1000;

/**
 * Erases closed trade-in requests' personal data once they pass the retention period:
 * a minute after start, then every 6 hours. Erasing twice is harmless, so several
 * instances may run it.
 */
@Injectable()
export class TradeInRequestRetention
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TradeInRequestRetention.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly requests: TradeInRequestService) {}

  onApplicationBootstrap() {
    this.timers = [
      setTimeout(() => void this.run(), FIRST_RUN_MS),
      setInterval(() => void this.run(), EVERY_MS),
    ];
    this.timers.forEach((timer) => timer.unref());
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
  }

  private async run() {
    try {
      await this.requests.eraseExpired();
    } catch (error) {
      // Retried at the next run; nothing is lost by waiting
      this.logger.error(
        `Erasing expired trade-in requests failed: ${getErrorMessage(error)}`,
        getErrorStack(error),
      );
    }
  }
}
