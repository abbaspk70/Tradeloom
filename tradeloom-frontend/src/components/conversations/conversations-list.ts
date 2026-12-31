import { CHAT_CONVERSATION_FILTERS, ChatConversationQuerySchema, type ChatConversationFilter, type ChatConversationQuery } from '@tradeloom/contracts';
import type { ListState } from '@/lib/list-state';

// The Conversations screen's address (dashboard-redesign.md → Foundations 2):
// /chat/conversations?filter=not_answered&search=…&page=2&conversation=… Pure, tested.

/** The filters in order; `all` sends none */
export const CONVERSATION_FILTERS = ['all', ...CHAT_CONVERSATION_FILTERS] as const;

export const CONVERSATIONS_LIST = {
  filter: { default: 'all', values: CONVERSATION_FILTERS },
  search: { default: '' },
  conversation: { default: '', opens: true },
};
export type ConversationsListState = ListState<typeof CONVERSATIONS_LIST>;

export const CONVERSATIONS_PAGE_SIZE = 25;

/** The list's request: the filter (none for all) and the search as the API takes it (trimmed, at most its length) */
export function toConversationsQuery(state: ConversationsListState): ChatConversationQuery {
  const filter = state.filter === 'all' ? undefined : (state.filter as ChatConversationFilter);
  const search = ChatConversationQuerySchema.shape.search.safeParse(state.search.trim() || undefined);
  return {
    page: state.page,
    limit: CONVERSATIONS_PAGE_SIZE,
    ...(filter && { filter }),
    ...(search.success && search.data && { search: search.data }),
  };
}
