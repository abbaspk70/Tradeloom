import { readFileSync } from 'node:fs';
import { CHAT_LAUNCHER_ICONS } from '@tradeloom/contracts';
import { describe, expect, it } from 'vitest';
import { LAUNCHER_ICONS } from './chat-launcher-icons';

// The widget is a plain script on shops' websites, so it keeps its own copy of the paths
const widget = readFileSync(new URL('../../../public/chat-widget.js', import.meta.url), 'utf8');

describe('LAUNCHER_ICONS', () => {
  it('has every icon the contract allows', () => {
    expect(Object.keys(LAUNCHER_ICONS).sort()).toEqual([...CHAT_LAUNCHER_ICONS].sort());
  });

  it('draws each icon as the widget does', () => {
    for (const [name, { path }] of Object.entries(LAUNCHER_ICONS)) {
      expect(widget).toContain(`    ${name}:\n      "${path}",`);
    }
  });
});
