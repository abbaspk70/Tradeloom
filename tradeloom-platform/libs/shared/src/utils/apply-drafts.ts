import { draftMessage } from '@tradeloom/contracts';
import { HttpException, type Logger } from '@nestjs/common';
import { getErrorMessage, getErrorStack } from './error-message';

/** What applying one draft did (docs/design/content-agent.md, designs 2 and 2b) */
export interface DraftOutcome {
  status: 'applied' | 'queued' | 'stale';
  error?: string;
}

export interface DraftFailure {
  status: 'failed';
  error: string;
}

/**
 * Applies an approved change set's drafts in order: each through `apply`, its
 * outcome stored by `save`. The first failure stops the run; drafts applied before
 * it stay applied. A caller error (HttpException) is shown as it is; anything else
 * is logged and shown as an unexpected error. Returns the set's error, or null when
 * every draft was applied (or skipped as stale).
 */
export async function applyDraftsInOrder<
  D extends { id: string; position: number },
  O extends DraftOutcome,
>(
  drafts: D[],
  apply: (draft: D) => Promise<O>,
  save: (draft: D, outcome: O | DraftFailure) => Promise<void>,
  logger: Logger,
): Promise<string | null> {
  for (const draft of drafts) {
    let outcome: O;
    try {
      outcome = await apply(draft);
    } catch (error) {
      const message =
        error instanceof HttpException
          ? getErrorMessage(error)
          : draftMessage('unexpected');
      if (!(error instanceof HttpException)) {
        logger.error(
          `Draft ${draft.id} failed: ${getErrorMessage(error)}`,
          getErrorStack(error),
        );
      }
      await save(draft, { status: 'failed', error: message });
      return `Stopped at draft ${draft.position + 1}: ${message}`;
    }
    await save(draft, outcome);
  }
  return null;
}
