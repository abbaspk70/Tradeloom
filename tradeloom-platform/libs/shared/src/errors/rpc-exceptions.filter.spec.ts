import { ConflictException, NotFoundException } from '@nestjs/common';
import { apiError } from '@tradeloom/contracts';
import { firstValueFrom } from 'rxjs';
import { RpcExceptionsFilter } from './rpc-exceptions.filter';
import { raiseAlert } from '../alerts/raise-alert';

jest.mock('../alerts/raise-alert', () => ({ raiseAlert: jest.fn() }));

const sent = (exception: unknown) =>
  firstValueFrom(
    new RpcExceptionsFilter('test-service').catch(exception),
  ).catch((payload: unknown) => payload);

describe('RpcExceptionsFilter', () => {
  it('sends an HttpException with its status', async () => {
    await expect(
      sent(new NotFoundException('Entity not found')),
    ).resolves.toEqual({
      status: 404,
      message: 'Entity not found',
    });
  });

  it("passes on another service's error with its status, not as a 500", async () => {
    await expect(
      sent({ status: 503, message: 'Image storage is not set up' }),
    ).resolves.toEqual({ status: 503, message: 'Image storage is not set up' });
  });

  beforeEach(() => jest.mocked(raiseAlert).mockClear());

  it('raises an alert for an unexpected error, never for a caller mistake', async () => {
    const failure = new Error('boom');
    await sent(failure);
    expect(raiseAlert).toHaveBeenCalledWith(
      'server_error',
      'test-service',
      failure,
    );
    await sent(new NotFoundException('Entity not found'));
    await sent({ status: 503, message: 'Image storage is not set up' });
    expect(raiseAlert).toHaveBeenCalledTimes(1);
  });

  it('hides anything else behind a 500', async () => {
    await expect(sent(new Error('select * from "User"'))).resolves.toEqual({
      status: 500,
      message: 'Internal server error',
      code: 'serverError',
    });
    await expect(sent({ status: 'bad', message: 'x' })).resolves.toEqual({
      status: 500,
      message: 'Internal server error',
      code: 'serverError',
    });
  });

  it('keeps an error’s code and values for the screens', async () => {
    await expect(
      sent(new ConflictException(apiError('chatKeyLimit', { max: 5 }))),
    ).resolves.toEqual({
      status: 409,
      message: 'At most 5 keys work at once: revoke one first',
      code: 'chatKeyLimit',
      values: { max: 5 },
    });
    // Relayed from another service, and an unknown code dropped
    await expect(
      sent({ status: 503, message: 'x', code: 'imageStorageNotSetUp' }),
    ).resolves.toEqual({
      status: 503,
      message: 'x',
      code: 'imageStorageNotSetUp',
    });
    await expect(
      sent({ status: 400, message: 'x', code: 'notACode' }),
    ).resolves.toEqual({ status: 400, message: 'x' });
  });
});
