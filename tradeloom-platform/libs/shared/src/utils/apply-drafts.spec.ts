import { ConflictException, Logger } from '@nestjs/common';
import { applyDraftsInOrder } from './apply-drafts';

const drafts = [0, 1, 2].map((position) => ({ id: `d${position}`, position }));

describe('applyDraftsInOrder', () => {
  const logError = jest.fn();
  const logger = { error: logError } as unknown as Logger;

  it('applies every draft in order and saves each outcome', async () => {
    const applied: string[] = [];
    const saved: [string, string][] = [];
    const failure = await applyDraftsInOrder(
      drafts,
      (draft) => {
        applied.push(draft.id);
        return Promise.resolve({
          status: draft.id === 'd1' ? ('stale' as const) : ('applied' as const),
        });
      },
      (draft, outcome) => {
        saved.push([draft.id, outcome.status]);
        return Promise.resolve();
      },
      logger,
    );
    expect(failure).toBeNull();
    expect(applied).toEqual(['d0', 'd1', 'd2']);
    expect(saved).toEqual([
      ['d0', 'applied'],
      ['d1', 'stale'],
      ['d2', 'applied'],
    ]);
  });

  it('stops at the first failure, showing a caller error as it is', async () => {
    const saved: unknown[] = [];
    const failure = await applyDraftsInOrder(
      drafts,
      (draft) =>
        draft.id === 'd1'
          ? Promise.reject(new ConflictException('Slug taken'))
          : Promise.resolve({ status: 'applied' as const }),
      (draft, outcome) => {
        saved.push([draft.id, outcome]);
        return Promise.resolve();
      },
      logger,
    );
    expect(failure).toBe('Stopped at draft 2: Slug taken');
    expect(saved).toEqual([
      ['d0', { status: 'applied' }],
      ['d1', { status: 'failed', error: 'Slug taken' }],
    ]);
  });

  it('hides an unexpected error’s text and logs it', async () => {
    const failure = await applyDraftsInOrder(
      drafts.slice(0, 1),
      () => Promise.reject(new Error('connection reset; secret query')),
      () => Promise.resolve(),
      logger,
    );
    expect(failure).toBe(
      'Stopped at draft 1: Unexpected error; see the service log',
    );
    expect(logError).toHaveBeenCalled();
  });
});
