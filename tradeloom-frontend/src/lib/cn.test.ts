import { describe, expect, it } from 'vitest';
import { cn } from './cn';

describe('cn', () => {
  it('joins classes, drops empty ones and lets a later class of the same kind win', () => {
    expect(cn('px-4 py-2', false, undefined, 'px-6')).toBe('py-2 px-6');
  });

  it('knows the theme colours, so a screen can override a variant', () => {
    expect(cn('bg-primary text-primary-foreground', 'bg-destructive')).toBe('text-primary-foreground bg-destructive');
  });
});
