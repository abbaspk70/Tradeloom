import { describe, expect, it } from 'vitest';
import { can, onlyPlanLacks, type Viewer } from './permissions';

const chatAdmin: Viewer = { role: 'TENANT_ADMIN', features: ['chat'] };
const chatStaff: Viewer = { role: 'USER', features: ['chat'] };
const fullStaff: Viewer = { role: 'USER', features: ['chat', 'catalog', 'store_sync', 'trade_in'] };
const owner: Viewer = { role: 'SUPER_ADMIN', features: ['chat'] };

describe('can', () => {
  it('Staff see leads, an admin also manages the chat (gateway: chat/leads ALL_ROLES, chat ADMIN_ROLES)', () => {
    expect(can(chatStaff, 'leads.view')).toBe(true);
    expect(can(chatStaff, 'chat.manage')).toBe(false);
    expect(can(chatStaff, 'conversations.view')).toBe(false);
    expect(can(chatAdmin, 'chat.manage')).toBe(true);
  });

  it('the plan decides: no catalog, no catalog screens, also for an admin', () => {
    expect(can(chatAdmin, 'catalog.view')).toBe(false);
    expect(can(fullStaff, 'catalog.view')).toBe(true);
    expect(can(fullStaff, 'integrations.manage')).toBe(false);
  });

  it('drafts: a catalog shop’s for everyone, a chat-only shop’s for admins', () => {
    expect(can(fullStaff, 'drafts.view')).toBe(true);
    expect(can(chatStaff, 'drafts.view')).toBe(false);
    expect(can(chatAdmin, 'drafts.view')).toBe(true);
    expect(can({ role: 'USER', features: ['trade_in'] }, 'drafts.view')).toBe(true);
  });

  it('settings: everyone sees them; the shop’s settings, team and billing are for admins (gateway: ADMIN_ROLES)', () => {
    expect(can(chatStaff, 'settings.view')).toBe(true);
    expect(can(chatStaff, 'settings.edit')).toBe(false);
    expect(can(chatStaff, 'team.manage')).toBe(false);
    expect(can(chatStaff, 'billing.manage')).toBe(false);
    expect(can(chatAdmin, 'settings.edit')).toBe(true);
    expect(can(chatAdmin, 'team.manage')).toBe(true);
  });

  it('the owner area is the platform owner’s only; the platform owner is also an admin', () => {
    expect(can(owner, 'owner.view')).toBe(true);
    expect(can(chatAdmin, 'owner.view')).toBe(false);
    expect(can(owner, 'billing.manage')).toBe(true);
  });
});

describe('onlyPlanLacks', () => {
  it('an admin whose plan lacks a part: true; Staff for an admin part: false', () => {
    expect(onlyPlanLacks(chatAdmin, 'catalog.view')).toBe(true);
    expect(onlyPlanLacks(chatAdmin, 'integrations.manage')).toBe(true);
    expect(onlyPlanLacks(chatStaff, 'integrations.manage')).toBe(false);
    expect(onlyPlanLacks(chatAdmin, 'leads.view')).toBe(false);
  });
});
