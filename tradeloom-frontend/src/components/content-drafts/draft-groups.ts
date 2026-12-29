import type { ContentDraft } from '@/types';

type Action = ContentDraft['action'];
type CollectionRulePayload = Extract<ContentDraft['payload'], { action: 'setCollectionRule' }>;

/** A draft with its place in the set's apply order (0-based). */
export interface PlacedDraft {
  draft: ContentDraft;
  index: number;
}

export interface DraftGroup {
  action: Action;
  drafts: PlacedDraft[];
}

/**
 * The drafts by kind, kinds in the order they first apply. Display only: the set
 * still applies in its stored order (pages before their orders and rules).
 */
export function groupDrafts(drafts: ContentDraft[]): DraftGroup[] {
  const groups = new Map<Action, PlacedDraft[]>();
  drafts.forEach((draft, index) => {
    const group = groups.get(draft.action) ?? [];
    group.push({ draft, index });
    groups.set(draft.action, group);
  });
  return [...groups].map(([action, placed]) => ({ action, drafts: placed }));
}

/** The references a page draft is known by: its draft:<key>, its page id once created or updated. */
function pageRefs(draft: ContentDraft): string[] {
  const { payload } = draft;
  if (payload.action === 'createNode') {
    return [...(payload.key ? [`draft:${payload.key}`] : []), ...(draft.nodeId ? [draft.nodeId] : [])];
  }
  if (payload.action === 'updateNode') return [payload.nodeId];
  return [];
}

/** Each page draft's collection rule drafts in the same set, by the page draft's id. */
export function rulesByPage(drafts: ContentDraft[]): Map<string, ContentDraft[]> {
  const rulesByRef = new Map<string, ContentDraft[]>();
  for (const draft of drafts) {
    if (draft.payload.action !== 'setCollectionRule') continue;
    const rules = rulesByRef.get(draft.payload.nodeId) ?? [];
    rules.push(draft);
    rulesByRef.set(draft.payload.nodeId, rules);
  }
  const byPage = new Map<string, ContentDraft[]>();
  for (const draft of drafts) {
    const rules = pageRefs(draft).flatMap((ref) => rulesByRef.get(ref) ?? []);
    if (rules.length > 0) byPage.set(draft.id, rules);
  }
  return byPage;
}

/**
 * A collection rule in one line: `tag equals "X" and product_type equals "Skärm"`. Columns and
 * relations are the store's own words; `words` are "and" and "or" in the reader's language.
 */
export function ruleText(payload: CollectionRulePayload, words: { and: string; or: string }): string {
  return payload.rules
    .map((rule) => `${rule.column} ${rule.relation.replaceAll('_', ' ')} "${rule.condition}"`)
    .join(` ${payload.matchPolicy === 'all' ? words.and : words.or} `);
}
