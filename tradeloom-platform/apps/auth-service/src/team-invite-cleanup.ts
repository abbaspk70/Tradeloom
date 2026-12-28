import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { getErrorMessage, getErrorStack } from '@app/shared';
import { TeamService } from './team.service';

const EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_RUN_MS = 60 * 1000;

/**
 * Deletes invitations a week past their expiry: a minute after start, then every 6 hours.
 * Deleting twice is harmless, so several instances may run it.
 */
@Injectable()
export class TeamInviteCleanup
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TeamInviteCleanup.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly team: TeamService) {}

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
      await this.team.deleteExpired();
    } catch (error) {
      this.logger.error(
        `Deleting expired invitations failed: ${getErrorMessage(error)}`,
        getErrorStack(error),
      );
    }
  }
}
