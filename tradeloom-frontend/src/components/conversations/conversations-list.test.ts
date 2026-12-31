import { describe, expect, it } from 'vitest';
import { readListState } from '@/lib/list-state';
import { CONVERSATIONS_LIST, CONVERSATIONS_PAGE_SIZE, toConversationsQuery } from './conversations-list';

const state = (query: string) => readListState(CONVERSATIONS_LIST, new URLSearchParams(query));

describe('the Conversations screen’s address', () => {
  it('opens on every conversation', () => {
    expect(toConversationsQuery(state(''))).toEqual({ page: 1, limit: CONVERSATIONS_PAGE_SIZE });
  });

  it('sends the filter and the trimmed search', () => {
    expect(toConversationsQuery(state('filter=disliked&search=%20skärm%20&page=3'))).toEqual({ page: 3, limit: CONVERSATIONS_PAGE_SIZE, filter: 'disliked', search: 'skärm' });
  });

  it('leaves out an unknown filter and a search the API would refuse (an edited link)', () => {
    expect(toConversationsQuery(state(`filter=spam&search=${'x'.repeat(101)}`))).toEqual({ page: 1, limit: CONVERSATIONS_PAGE_SIZE });
  });
});
