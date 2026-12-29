import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  RpcExceptionFilter,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { Prisma } from '@prisma/client';
import { Observable, throwError } from 'rxjs';
import {
  apiError,
  isApiErrorCode,
  type ApiErrorCode,
  type ApiErrorValues,
} from '@tradeloom/contracts';
import { getErrorMessage, getErrorStack } from '../utils/error-message';
import { raiseAlert } from '../alerts/raise-alert';

/** Error shape every TCP service sends to the gateway. */
export interface RpcErrorPayload {
  status: number;
  message: string | string[];
  /** The error's code and values for the screens (docs/design/languages.md, step 4) */
  code?: ApiErrorCode;
  values?: ApiErrorValues;
}

/** The code and values of an error body that has them (`apiError(...)`) */
export function codeOf(
  body: unknown,
): Pick<RpcErrorPayload, 'code' | 'values'> {
  if (typeof body !== 'object' || body === null) return {};
  const { code, values } = body as { code?: unknown; values?: unknown };
  if (!isApiErrorCode(code)) return {};
  return typeof values === 'object' && values !== null
    ? { code, values: values as ApiErrorValues }
    : { code };
}

// What a TCP call rejects with when the other service answered with an error
function isRpcErrorPayload(value: unknown): value is RpcErrorPayload {
  if (typeof value !== 'object' || value === null) return false;
  const { status, message } = value as { status?: unknown; message?: unknown };
  return (
    typeof status === 'number' &&
    status >= 400 &&
    status < 600 &&
    (typeof message === 'string' ||
      (Array.isArray(message) &&
        message.every((part) => typeof part === 'string')))
  );
}

// Prisma known-request errors that are caller mistakes, not server failures
const PRISMA_STATUS: Record<string, RpcErrorPayload> = {
  P2002: { status: HttpStatus.CONFLICT, ...apiError('alreadyExists') },
  P2025: { status: HttpStatus.NOT_FOUND, ...apiError('notFound') },
};

/**
 * Global filter for TCP microservices. Without it, Nest's TCP transport turns
 * every non-RpcException (NotFoundException, ConflictException, ...) into a
 * generic error and the gateway answers 500.
 */
@Catch()
export class RpcExceptionsFilter implements RpcExceptionFilter<unknown> {
  private readonly logger = new Logger(RpcExceptionsFilter.name);

  /** `service`: the app's name in alerts, e.g. auth-service */
  constructor(private readonly service: string) {}

  catch(exception: unknown): Observable<never> {
    return throwError(() => this.toPayload(exception));
  }

  private toPayload(exception: unknown): RpcErrorPayload {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      const message =
        typeof response === 'object' &&
        response !== null &&
        'message' in response
          ? (response as { message: string | string[] }).message
          : exception.message;
      return { status: exception.getStatus(), message, ...codeOf(response) };
    }

    if (exception instanceof RpcException) {
      const error = exception.getError();
      if (typeof error === 'object' && error !== null && 'status' in error) {
        return error as RpcErrorPayload;
      }
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        message: typeof error === 'string' ? error : 'Internal server error',
      };
    }

    // Another service's error, passed on by a service that called it (entity-service
    // relaying image-service's 503): keep its status and message
    if (isRpcErrorPayload(exception)) {
      return {
        status: exception.status,
        message: exception.message,
        ...codeOf(exception),
      };
    }

    if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      PRISMA_STATUS[exception.code]
    ) {
      return PRISMA_STATUS[exception.code];
    }

    // Unexpected: log the details here, send nothing internal to the client
    // Message and frames separately: a raw Prisma stack would contain query values
    this.logger.error(
      getErrorMessage(exception, String(exception)),
      getErrorStack(exception),
    );
    // The operator hears of it (observability.md O2); a caller's mistake above never alerts
    raiseAlert('server_error', this.service, exception);
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      ...apiError('serverError'),
    };
  }
}
