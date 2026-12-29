import {
  ArgumentsHost,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { apiError } from '@app/shared';
import { MicroserviceErrorsFilter } from './microservice-errors.filter';

/** What the filter hands to Nest's default handling: the HTTP status and body */
function answered(exception: unknown): { status: number; body: unknown } {
  const passed = jest
    .spyOn(BaseExceptionFilter.prototype, 'catch')
    .mockImplementation(() => undefined);
  new MicroserviceErrorsFilter().catch(exception, {} as ArgumentsHost);
  const sent = passed.mock.calls[0][0] as HttpException;
  passed.mockRestore();
  return { status: sent.getStatus(), body: sent.getResponse() };
}

describe('MicroserviceErrorsFilter', () => {
  it('answers a service’s error with its status, message, code and values', () => {
    expect(
      answered({
        status: 409,
        message: 'At most 5 keys work at once: revoke one first',
        code: 'chatKeyLimit',
        values: { max: 5 },
      }),
    ).toEqual({
      status: 409,
      body: {
        statusCode: 409,
        message: 'At most 5 keys work at once: revoke one first',
        error: 'Conflict',
        code: 'chatKeyLimit',
        values: { max: 5 },
      },
    });
  });

  it('answers a service’s error without a code as before', () => {
    expect(answered({ status: 404, message: 'Entity not found' })).toEqual({
      status: 404,
      body: {
        statusCode: 404,
        message: 'Entity not found',
        error: 'Not Found',
      },
    });
  });

  it('gives the gateway’s own coded errors the usual body', () => {
    expect(
      answered(
        new ForbiddenException(
          apiError('planLacksFeature', { feature: 'chat' }),
        ),
      ),
    ).toEqual({
      status: 403,
      body: {
        statusCode: 403,
        message: "Your shop's plan does not include chat",
        error: 'Forbidden',
        code: 'planLacksFeature',
        values: { feature: 'chat' },
      },
    });
  });
});
