import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of, defer } from 'rxjs';
import {
  getCorrelationId,
  normalizeCorrelationId,
  runInJobContext,
  runWithCorrelationId,
  takeCorrelationId,
  withCorrelationId,
} from './correlation-context';
import { CorrelationInterceptor } from './correlation.interceptor';
import { CorrelationLogger } from './correlation-logger';

const ID = 'req-1234abcd';

describe('correlation context', () => {
  it('keeps a valid incoming id and replaces anything else', () => {
    expect(normalizeCorrelationId(ID)).toBe(ID);
    for (const bad of [
      undefined,
      '',
      'short',
      'has space in it',
      'x'.repeat(65),
      'a\nforged log line',
      ['req-1234abcd'],
    ]) {
      const id = normalizeCorrelationId(bad);
      expect(id).not.toBe(bad);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it('adds the current id to outgoing payloads only inside a context', () => {
    expect(withCorrelationId({ tenantId: 't1' })).toEqual({ tenantId: 't1' });
    runWithCorrelationId(ID, () => {
      expect(withCorrelationId({ tenantId: 't1' })).toEqual({
        tenantId: 't1',
        correlationId: ID,
      });
    });
  });

  it('strips the id from a received payload', () => {
    const payload = { tenantId: 't1', correlationId: ID };
    expect(takeCorrelationId(payload)).toBe(ID);
    expect(payload).toEqual({ tenantId: 't1' });
    expect(takeCorrelationId({ tenantId: 't1' })).toBeUndefined();
  });

  it('restores the id from job data, across awaits', async () => {
    const seen = await runInJobContext({ correlationId: ID }, async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return getCorrelationId();
    });
    expect(seen).toBe(ID);
    expect(getCorrelationId()).toBeUndefined();
  });
});

describe('CorrelationInterceptor', () => {
  const rpcContext = (data: unknown) =>
    ({
      getType: () => 'rpc',
      switchToRpc: () => ({ getData: () => data }),
    }) as unknown as ExecutionContext;

  it('runs the handler with the caller id and hides it from the payload', async () => {
    const payload = { tenantId: 't1', correlationId: ID };
    let seenId: string | undefined;
    let seenPayload: unknown;
    const handler: CallHandler = {
      handle: () =>
        defer(async () => {
          await Promise.resolve();
          seenId = getCorrelationId();
          seenPayload = { ...payload };
          return 'ok';
        }),
    };
    const result = await lastValueFrom(
      new CorrelationInterceptor().intercept(rpcContext(payload), handler),
    );
    expect(result).toBe('ok');
    expect(seenId).toBe(ID);
    expect(seenPayload).toEqual({ tenantId: 't1' });
  });

  it('assigns an id when the caller sent none', async () => {
    let seenId: string | undefined;
    const handler: CallHandler = {
      handle: () => defer(() => of((seenId = getCorrelationId()))),
    };
    await lastValueFrom(
      new CorrelationInterceptor().intercept(rpcContext({}), handler),
    );
    expect(seenId).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('CorrelationLogger', () => {
  const capture = (json: boolean) => {
    const writes: string[] = [];
    const spy = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        writes.push(String(chunk));
        return true;
      });
    const logger = new CorrelationLogger({ json, colors: false });
    runWithCorrelationId(ID, () => logger.log('hello', 'Test'));
    logger.log('outside', 'Test');
    spy.mockRestore();
    return writes;
  };

  it('prefixes text lines with the current id', () => {
    const [inside, outside] = capture(false);
    expect(inside).toContain(`[cid:${ID}] [Test] hello`);
    expect(outside).not.toContain('cid:');
  });

  it('adds a correlationId field to JSON lines', () => {
    const [inside, outside] = capture(true);
    expect(JSON.parse(inside)).toMatchObject({
      message: 'hello',
      context: 'Test',
      correlationId: ID,
    });
    expect(JSON.parse(outside)).not.toHaveProperty('correlationId');
  });
});

describe('CorrelationLogger objects', () => {
  it('prints a structured event on one prefixed line in text mode', () => {
    const writes: string[] = [];
    const spy = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        writes.push(String(chunk));
        return true;
      });
    const logger = new CorrelationLogger({ colors: false });
    runWithCorrelationId(ID, () =>
      logger.log(
        { event: 'sync_completed', resourceId: 'r1', durationMs: 12 },
        'Test',
      ),
    );
    spy.mockRestore();
    expect(writes).toHaveLength(1);
    expect(writes[0].trimEnd().split('\n')).toHaveLength(1);
    expect(writes[0]).toContain(`[cid:${ID}]`);
    expect(writes[0]).toContain("event: 'sync_completed'");
  });
});
