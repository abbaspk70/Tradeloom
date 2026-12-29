import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { ContentDraftInputSchema } from '@tradeloom/contracts';
import type { ContentDraft } from '@/types';
import { groupDrafts, ruleText, rulesByPage } from './draft-groups';

const view = { pageName: null, parentPath: [], current: {}, before: [], after: [], names: {} };
const n22 = '00000000-0000-4000-8000-000000000022';
const n23 = '00000000-0000-4000-8000-000000000023';
let next = 0;
// A draft as the agent sends it, parsed as the API stores it
function draft(request: z.input<typeof ContentDraftInputSchema>, nodeId: string | null = null): ContentDraft {
  const payload = ContentDraftInputSchema.parse(request);
  next += 1;
  return {
    id: `d${next}`,
    changeSetId: 's1',
    tenantId: 't1',
    position: next,
    action: payload.action,
    key: payload.action === 'createNode' ? (payload.key ?? null) : null,
    nodeId,
    payload,
    status: 'pending',
    error: null,
    warnings: [],
    baseUpdatedAt: null,
    appliedAt: null,
    createdAt: '2026-12-04T10:00:00.000Z',
    view,
  };
}
const rule = (nodeId: string, condition: string) =>
  draft({
    action: 'setCollectionRule',
    nodeId,
    provider: 'shopify',
    matchPolicy: 'all',
    rules: [
      { column: 'tag', relation: 'equals', condition },
      { column: 'product_type', relation: 'equals', condition: 'Skärm' },
    ],
  });

describe('groupDrafts', () => {
  it('groups by kind in the order kinds first apply, keeping each draft’s place', () => {
    const drafts = [
      draft({ action: 'createNode', key: 's24', node: { name: 'S24', parentId: null } }),
      draft({ action: 'createNode', key: 's23', node: { name: 'S23', parentId: null } }),
      draft({ action: 'reorderNodes', parentId: null, nodeIds: ['draft:s24', 'draft:s23'] }),
      rule('draft:s24', 'S24 Reservdelar'),
    ];
    const groups = groupDrafts(drafts);
    expect(groups.map((group) => group.action)).toEqual(['createNode', 'reorderNodes', 'setCollectionRule']);
    expect(groups[0].drafts.map((placed) => placed.index)).toEqual([0, 1]);
    expect(groups[2].drafts[0].index).toBe(3);
  });
});

describe('rulesByPage', () => {
  it('pairs a rule with its new page by key, its applied page by id, an updated page by id', () => {
    const fresh = draft({ action: 'createNode', key: 's24', node: { name: 'S24', parentId: null } });
    const applied = draft({ action: 'createNode', key: 's23', node: { name: 'S23', parentId: null } }, n23);
    const updated = draft({ action: 'updateNode', nodeId: n22, changes: { title: 'S22' } });
    const other = draft({ action: 'createNode', node: { name: 'No rule', parentId: null } });
    const r24 = rule('draft:s24', 'S24 Reservdelar');
    const r23 = rule(n23, 'S23 Reservdelar');
    const r22 = rule(n22, 'S22 Reservdelar');
    const byPage = rulesByPage([fresh, applied, updated, other, r24, r23, r22]);
    expect(byPage.get(fresh.id)).toEqual([r24]);
    expect(byPage.get(applied.id)).toEqual([r23]);
    expect(byPage.get(updated.id)).toEqual([r22]);
    expect(byPage.has(other.id)).toBe(false);
  });
});

describe('ruleText', () => {
  const words = { and: 'and', or: 'or' };
  it('reads a rule in one line, joined by its match policy', () => {
    const payload = rule('draft:s24', 'Galaxy S24 Reservdelar').payload;
    if (payload.action !== 'setCollectionRule') throw new Error('not a rule');
    expect(ruleText(payload, words)).toBe('tag equals "Galaxy S24 Reservdelar" and product_type equals "Skärm"');
    expect(
      ruleText({ ...payload, matchPolicy: 'any', rules: [{ column: 'title', relation: 'not_contains', condition: 'Case' }] }, words),
    ).toBe('title not contains "Case"');
    expect(ruleText(payload, { and: 'och', or: 'eller' })).toContain('" och product_type');
  });
});
