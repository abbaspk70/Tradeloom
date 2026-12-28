import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { getErrorMessage, getErrorStack } from '@app/shared';
import { ShopRetentionService } from './shop-retention.service';

const EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_RUN_MS = 2 * 60 * 1000;

/**
 * Deletes the shops the retention periods name: two minutes after start, then every
 * 6 hours. Each delete repeats its condition, so several instances may run it.
 */
@Injectable()
export class ShopRetentionWorker
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ShopRetentionWorker.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly retention: ShopRetentionService) {}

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
      await this.retention.deleteDue();
    } catch (error) {
      // Retried at the next run; nothing is lost by waiting
      this.logger.error(
        `Deleting shops past their retention failed: ${getErrorMessage(error)}`,
        getErrorStack(error),
      );
    }
  }
}
