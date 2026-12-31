import { Controller, HttpCode, HttpStatus, Logger, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ClientErrorReportSchema,
  raiseAlert,
  scrubClientErrorPath,
  scrubClientErrorText,
} from '@app/shared';
import type { ClientErrorReport } from '@app/shared';
import { Public } from '../decorators/public.decorator';
import { ZodBody } from '../decorators/zod.decorator';
import { CLIENT_ERROR_THROTTLE } from '../throttle';
import { BrowserAlertBudget } from './browser-alert-budget';

/** Browser errors that become alerts per gateway and hour (the rest are only logged) */
const BROWSER_ALERTS_PER_HOUR = 20;

/**
 * POST /client-errors (public): a screen broke in a browser (docs/design/dashboard-redesign.md
 * → Gaps found in review, 4). The dashboard's frame sends the error's message and the
 * screen's path, already scrubbed; they are scrubbed again here (never trust the client)
 * and raised as a `browser_error` alert, one per kind of error and hour. Public because a
 * screen can break before or without a sign-in; no tenant, person or request data is taken.
 */
@Controller('client-errors')
export class ClientErrorsController {
  private readonly logger = new Logger(ClientErrorsController.name);
  private readonly budget = new BrowserAlertBudget(BROWSER_ALERTS_PER_HOUR);

  @Post()
  @Public()
  @Throttle(CLIENT_ERROR_THROTTLE)
  @HttpCode(HttpStatus.NO_CONTENT)
  report(@ZodBody(ClientErrorReportSchema) report: ClientErrorReport): void {
    const path = scrubClientErrorPath(report.path);
    const alerted = this.budget.take();
    this.logger.warn({
      event: 'browser_error',
      kind: report.kind,
      path,
      alerted,
    });
    if (!alerted) return;
    raiseAlert(
      'browser_error',
      'dashboard',
      new Error(scrubClientErrorText(report.message)),
      { path, browserKind: report.kind },
    );
  }
}
