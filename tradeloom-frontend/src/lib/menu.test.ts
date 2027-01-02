import type { OfferedPlan } from '@tradeloom/contracts';
import { describe, expect, it } from 'vitest';
import { activeHref, activeItemId, buildMenu, lockOffer, phoneBarItems } from './menu';
import type { Viewer } from './permissions';

const plan = (name: string, features: OfferedPlan['features']): OfferedPlan => ({ key: name.toLowerCase(), name, features, monthlyMessages: 1000, chatServices: 200, prices: [] });
const PLANS = [plan('Chat', ['chat']), plan('Chat Pro', ['chat', 'catalog'])];

const ids = (viewer: Viewer) => buildMenu(viewer, PLANS).map((group) => `${group.id}: ${group.items.map((item) => (item.locked ? `${item.id}🔒` : item.id)).join(' ')}`);

describe('buildMenu', () => {
  it('a chat-only shop’s admin: the daily work, the chatbot, and the parts the plan lacks locked', () => {
    expect(ids({ role: 'TENANT_ADMIN', features: ['chat'] })).toEqual([
      'daily: home leads conversations unanswered drafts',
      'knowledge: chatbot catalog🔒 tradeIn🔒',
      'webShop: integrations🔒',
    ]);
  });

  it('a chat-only shop’s Staff: the overview and leads, nothing locked', () => {
    expect(ids({ role: 'USER', features: ['chat'] })).toEqual(['daily: home leads']);
  });

  it('a shop with every part: setup pages under the catalog screens, no locks', () => {
    const groups = buildMenu({ role: 'TENANT_ADMIN', features: ['chat', 'catalog', 'store_sync', 'trade_in'] }, PLANS);
    expect(groups.flatMap((group) => group.items).some((item) => item.locked)).toBe(false);
    expect(groups.find((group) => group.id === 'knowledge')?.items.map((item) => item.id)).toEqual(['chatbot', 'services', 'entities', 'pages', 'tradeIn']);
  });

  it('the platform owner also gets the owner group', () => {
    expect(ids({ role: 'SUPER_ADMIN', features: ['chat', 'catalog', 'store_sync', 'trade_in'] }).at(-1)).toBe('owner: signups shops demos plans billing');
  });
});

describe('lockOffer', () => {
  it('names the first offered plan with the part, else contact', () => {
    expect(lockOffer('catalog', PLANS)).toEqual({ kind: 'plan', planName: 'Chat Pro' });
    expect(lockOffer('store_sync', PLANS)).toEqual({ kind: 'contact' });
  });

  it('a locked item carries its offer', () => {
    const knowledge = buildMenu({ role: 'TENANT_ADMIN', features: ['chat'] }, PLANS).find((group) => group.id === 'knowledge');
    expect(knowledge?.items.find((item) => item.id === 'catalog')?.locked).toEqual({ feature: 'catalog', offer: { kind: 'plan', planName: 'Chat Pro' } });
  });
});

describe('the active item', () => {
  const groups = buildMenu({ role: 'TENANT_ADMIN', features: ['chat', 'catalog'] }, PLANS);

  it('the longest match wins: Leads, not the chatbot', () => {
    expect(activeHref(groups, '/chat/leads')).toBe('/chat/leads');
    expect(activeItemId(groups, '/chat')).toBe('chatbot');
  });

  it('a setup page belongs to its screen; settings is found too', () => {
    expect(activeHref(groups, '/service-templates')).toBe('/service-templates');
    expect(activeItemId(groups, '/service-templates')).toBe('services');
    expect(activeItemId(groups, '/settings')).toBe('settings');
    expect(activeItemId(groups, '/somewhere')).toBeNull();
  });
});

describe('phoneBarItems', () => {
  it('the first three daily items', () => {
    expect(phoneBarItems(buildMenu({ role: 'TENANT_ADMIN', features: ['chat'] }, PLANS)).map((item) => item.id)).toEqual(['home', 'leads', 'conversations']);
    expect(phoneBarItems(buildMenu({ role: 'USER', features: ['chat'] }, PLANS)).map((item) => item.id)).toEqual(['home', 'leads']);
  });
});
