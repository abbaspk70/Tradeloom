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
import { getErrorMessage, getErrorStack } from '../utils/error-message';

/** Error shape every TCP service sends to the gateway. */
export interface RpcErrorPayload {
  status: number;
  message: string | string[];
}

// Prisma known-request errors that are caller mistakes, not server failures
const PRISMA_STATUS: Record<string, { status: number; message: string }> = {
  P2002: {
    status: HttpStatus.CONFLICT,
    message: 'A record with these values already exists',
  },
  P2025: { status: HttpStatus.NOT_FOUND, message: 'Record not found' },
};

/**
 * Global filter for TCP microservices. Without it, Nest's TCP transport turns
 * every non-RpcException (NotFoundException, ConflictException, ...) into a
 * generic error and the gateway answers 500.
 */
@Catch()
export class RpcExceptionsFilter implements RpcExceptionFilter<unknown> {
  private readonly logger = new Logger(RpcExceptionsFilter.name);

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
      return { status: exception.getStatus(), message };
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
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    };
  }
}
