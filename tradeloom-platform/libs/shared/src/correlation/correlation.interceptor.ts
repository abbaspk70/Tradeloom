import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { runWithCorrelationId, takeCorrelationId } from './correlation-context';

/**
 * Restores the caller's correlation id around every @MessagePattern handler.
 * Registered in each service's main.ts. next.handle() is called inside the context
 * because Nest binds the handler to the async context current at that call.
 */
@Injectable()
export class CorrelationInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'rpc') {
      return next.handle();
    }
    const id = takeCorrelationId(context.switchToRpc().getData());
    return new Observable((subscriber) =>
      runWithCorrelationId(id, () => next.handle().subscribe(subscriber)),
    );
  }
}
