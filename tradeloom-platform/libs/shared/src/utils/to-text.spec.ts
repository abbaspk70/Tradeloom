import { toText } from './to-text';

describe('toText', () => {
  it('keeps what String() gives for primitives', () => {
    expect(toText('iPhone 15')).toBe('iPhone 15');
    expect(toText(12.5)).toBe('12.5');
    expect(toText(false)).toBe('false');
    expect(toText(10n)).toBe('10');
  });

  it('turns null and undefined into an empty string', () => {
    expect(toText(null)).toBe('');
    expect(toText(undefined)).toBe('');
  });

  it('comma-joins arrays like String() does', () => {
    expect(toText(['a', 'b', 3])).toBe(String(['a', 'b', 3]));
    expect(toText([null, 'x'])).toBe(',x');
  });

  it('writes objects as JSON, never [object Object]', () => {
    expect(toText({ color: 'black' })).toBe('{"color":"black"}');
    expect(toText([{ id: 1 }])).toBe('{"id":1}');
  });

  it('writes dates as ISO strings', () => {
    expect(toText(new Date('2026-10-30T12:00:00Z'))).toBe(
      '2026-10-30T12:00:00.000Z',
    );
  });
});
