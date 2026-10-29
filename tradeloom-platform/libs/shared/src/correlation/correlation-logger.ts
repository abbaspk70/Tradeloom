import { ConsoleLogger, ConsoleLoggerOptions, LogLevel } from '@nestjs/common';
import { getCorrelationId } from './correlation-context';

/**
 * ConsoleLogger that adds the current correlation id to every line: as a
 * `[cid:...]` prefix in text output, as a `correlationId` field in JSON output.
 * LOG_FORMAT=json switches every service to one JSON object per line.
 */
export class CorrelationLogger extends ConsoleLogger {
  constructor(options: ConsoleLoggerOptions = {}) {
    const json = options.json ?? process.env.LOG_FORMAT === 'json';
    super({
      json,
      // Text mode: a logged object stays on one line, so it keeps its [cid:...] prefix
      ...(!json && { compact: true, breakLength: Infinity }),
      ...options,
    });
  }

  protected formatContext(context: string): string {
    const correlationId = getCorrelationId();
    const contextMessage = super.formatContext(context);
    return correlationId
      ? `[cid:${correlationId}] ${contextMessage}`
      : contextMessage;
  }

  protected getJsonLogObject(
    message: unknown,
    options: {
      context: string;
      logLevel: LogLevel;
      writeStreamType?: 'stdout' | 'stderr';
      errorStack?: unknown;
    },
  ) {
    const correlationId = getCorrelationId();
    const logObject = super.getJsonLogObject(message, options);
    return correlationId ? { ...logObject, correlationId } : logObject;
  }
}
