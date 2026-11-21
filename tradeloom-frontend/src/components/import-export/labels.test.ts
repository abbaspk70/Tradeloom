import { describe, expect, it } from 'vitest';
import { countLabel, pluralLabel } from './labels';

describe('pluralLabel', () => {
  it('turns a consonant + y into ies', () => {
    expect(pluralLabel('Entity')).toBe('Entities');
    expect(pluralLabel('entity')).toBe('entities');
  });
  it('adds s otherwise', () => {
    expect(pluralLabel('Node')).toBe('Nodes');
    expect(pluralLabel('Service')).toBe('Services');
    expect(pluralLabel('Day')).toBe('Days');
  });
});

describe('countLabel', () => {
  it('uses the singular for one only', () => {
    expect(countLabel(1, 'entity')).toBe('1 entity');
    expect(countLabel(4, 'entity')).toBe('4 entities');
    expect(countLabel(0, 'Node')).toBe('0 Nodes');
  });
});
