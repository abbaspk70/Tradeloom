import { describe, expect, it } from 'vitest';
import { clearable, clearedAsEmpty, optionalBoolean } from './cells';

describe('import cells', () => {
  it('clears for a "-" cell and keeps for an empty one', () => {
    expect(clearable(' - ', Number)).toBeNull();
    expect(clearable('5', Number)).toBe(5);
    expect(clearedAsEmpty('-')).toBe('');
    expect(clearedAsEmpty(undefined)).toBeUndefined();
    expect(clearedAsEmpty('x')).toBe('x');
  });

  it('reads yes and no, also in Swedish, and refuses anything else', () => {
    expect(optionalBoolean('Ja', 'Active', 2)).toBe(true);
    expect(optionalBoolean('0', 'Active', 2)).toBe(false);
    expect(optionalBoolean('', 'Active', 2)).toBeUndefined();
    expect(() => optionalBoolean('kanske', 'Active', 3)).toThrow('Row 3: Active "kanske" is not yes or no');
  });
});
