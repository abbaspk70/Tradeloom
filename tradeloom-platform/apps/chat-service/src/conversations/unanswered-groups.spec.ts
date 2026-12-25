import { groupUnanswered } from './unanswered-groups';

const asked = (
  text: string,
  minute: number,
  conversationId = `c${minute}`,
) => ({
  text,
  askedAt: new Date(Date.UTC(2026, 11, 25, 10, 60 - minute)).toISOString(),
  conversationId,
});

describe('groupUnanswered', () => {
  it('groups questions with mostly the same words, in any case and punctuation', () => {
    const groups = groupUnanswered([
      asked('Vad kostar skärmbyte iPhone 13?', 1),
      asked('Har ni öppet på söndag?', 2),
      asked('vad kostar skärmbyte på iphone 13', 3),
    ]);
    expect(groups.map((group) => group.count)).toEqual([2, 1]);
    expect(groups[0].questions.map((q) => q.conversationId)).toEqual([
      'c1',
      'c3',
    ]);
    expect(groups[0].lastAskedAt).toBe(groups[0].questions[0].askedAt);
  });

  it('keeps questions apart when only small words are shared', () => {
    const groups = groupUnanswered([
      asked('kan ni ringa mig', 1),
      asked('kan ni laga min dator', 2),
    ]);
    expect(groups).toHaveLength(2);
  });

  it('puts the groups asked most first, and among equals the most recent', () => {
    const groups = groupUnanswered([
      asked('Tar ni Swish?', 1),
      asked('Lagar ni tvättmaskiner?', 2),
      asked('lagar ni tvättmaskiner', 3),
      asked('Öppettider jul', 4),
    ]);
    expect(groups.map((group) => group.questions[0].text)).toEqual([
      'Lagar ni tvättmaskiner?',
      'Tar ni Swish?',
      'Öppettider jul',
    ]);
  });

  it('groups questions without words by their text, and lists at most ten of a group', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      asked('iPhone 15 batteri?', i + 3),
    );
    const groups = groupUnanswered([asked('?', 1), asked('?', 2), ...many]);
    expect(groups[0]).toMatchObject({ count: 12 });
    expect(groups[0].questions).toHaveLength(10);
    expect(groups[1]).toMatchObject({ count: 2 });
  });
});
