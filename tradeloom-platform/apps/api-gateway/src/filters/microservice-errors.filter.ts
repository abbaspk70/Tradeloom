import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { codeOf, raiseAlert } from '@app/shared';

/**
 * Turns `{ status, message }` errors rejected by TCP services (see RpcExceptionsFilter
 * in @app/shared) into the matching HTTP response. Everything else — HttpExceptions
 * thrown here, unexpected errors — goes to Nest's default handling.
 */
@Catch()
export class MicroserviceErrorsFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    // The gateway's own errors with a code (`apiError(...)`): the usual body around it
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const coded = codeOf(response);
      if (coded.code) {
        const { message } = response as { message: string };
        super.catch(
          this.httpError(exception.getStatus(), message, coded),
          host,
        );
        return;
      }
    }
    const status = this.rpcStatus(exception);
    if (status === null) {
      // The gateway's own unexpected error (a service's 500 was raised by the service)
      if (!(exception instanceof HttpException)) {
        raiseAlert('server_error', 'api-gateway', exception);
      }
      super.catch(exception, host);
      return;
    }
    const { message } = exception as { message?: string | string[] };
    super.catch(
      this.httpError(status, message ?? 'An error occurred', codeOf(exception)),
      host,
    );
  }

  /** `{ statusCode, message, error, code?, values? }`: the code is for the screens */
  private httpError(
    status: number,
    message: string | string[],
    coded: ReturnType<typeof codeOf>,
  ): HttpException {
    return new HttpException(
      {
        statusCode: status,
        message,
        error: HttpStatus[status]
          ? this.toPhrase(HttpStatus[status])
          : undefined,
        ...coded,
      },
      status,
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
