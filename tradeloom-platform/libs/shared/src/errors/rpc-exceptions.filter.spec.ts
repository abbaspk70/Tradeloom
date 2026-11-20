import { NotFoundException } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { RpcExceptionsFilter } from './rpc-exceptions.filter';

const sent = (exception: unknown) =>
  firstValueFrom(new RpcExceptionsFilter().catch(exception)).catch(
    (payload: unknown) => payload,
  );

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

  it('hides anything else behind a 500', async () => {
    await expect(sent(new Error('select * from "User"'))).resolves.toEqual({
      status: 500,
      message: 'Internal server error',
    });
    await expect(sent({ status: 'bad', message: 'x' })).resolves.toEqual({
      status: 500,
      message: 'Internal server error',
    });
  });
});
