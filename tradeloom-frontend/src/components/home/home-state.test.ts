import { describe, expect, it } from 'vitest';
import type { SetupStep } from '@/components/dashboard/setup-steps';
import { homeState } from './home-state';

const step = (key: string, done: boolean): SetupStep => ({ key, text: 'chatBusiness', href: '/settings', done });
const steps = (...done: boolean[]) => ['business', 'hours', 'services', 'answers', 'try', 'switch-on', 'paste'].map((key, index) => step(key, done[index] ?? false));

describe('homeState', () => {
  it('a shop without the chat gets its own setup', () => {
    expect(homeState({ hasChat: false, chatSteps: null, planEnded: false })).toEqual({ kind: 'no-chat' });
  });

  it('an ended plan shows the customers waiting, whatever the setup', () => {
    expect(homeState({ hasChat: true, chatSteps: steps(), planEnded: true })).toEqual({ kind: 'contact-only' });
  });

  it('is setting up until the chat is on the website, the first open step current', () => {
    const state = homeState({ hasChat: true, chatSteps: steps(true, true, false), planEnded: false });
    expect(state).toEqual({ kind: 'setting-up', current: expect.objectContaining({ key: 'services' }) as unknown, done: 2, total: 7 });
  });

  it('runs once a visitor has written, keeping the steps still open beside it', () => {
    const state = homeState({ hasChat: true, chatSteps: steps(true, false, true, true, true, true, true), planEnded: false });
    expect(state).toEqual({ kind: 'running', openSteps: [expect.objectContaining({ key: 'hours' })] });
    expect(homeState({ hasChat: true, chatSteps: steps(true, true, true, true, true, true, true), planEnded: false })).toEqual({ kind: 'running', openSteps: [] });
  });

  it('Staff, who cannot read the setup, see the running home', () => {
    expect(homeState({ hasChat: true, chatSteps: null, planEnded: false })).toEqual({ kind: 'running', openSteps: [] });
  });
});
