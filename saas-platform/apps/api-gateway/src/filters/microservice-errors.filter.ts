import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/**
 * Turns `{ status, message }` errors rejected by TCP services (see RpcExceptionsFilter
 * in @app/shared) into the matching HTTP response. Everything else — HttpExceptions
 * thrown here, unexpected errors — goes to Nest's default handling.
 */
@Catch()
export class MicroserviceErrorsFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const status = this.rpcStatus(exception);
    if (status === null) {
      super.catch(exception, host);
      return;
    }
    const { message } = exception as { message?: string | string[] };
    super.catch(
      new HttpException(
        {
          statusCode: status,
          message: message ?? 'An error occurred',
          error: HttpStatus[status]
            ? this.toPhrase(HttpStatus[status])
            : undefined,
        },
        status,
      ),
      host,
    );
  }

  // Plain objects from services carry `status` (or `statusCode`) as an HTTP code
  private rpcStatus(exception: unknown): number | null {
    if (
      exception instanceof HttpException ||
      typeof exception !== 'object' ||
      exception === null
    ) {
      return null;
    }
    const { status, statusCode } = exception as {
      status?: unknown;
      statusCode?: unknown;
    };
    const code = typeof status === 'number' ? status : statusCode;
    return typeof code === 'number' && code >= 400 && code <= 599 ? code : null;
  }

  // NOT_FOUND → "Not Found"
  private toPhrase(name: string): string {
    return name
      .toLowerCase()
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
}
