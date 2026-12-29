import { describe, expect, it } from 'vitest';
import { starterQuestions } from './chat-question-starters';

describe('starterQuestions', () => {
  it('offers the questions in the chat’s language', () => {
    expect(starterQuestions('sv', [])[0]).toBe('Behöver jag boka tid?');
    expect(starterQuestions('en', [])[0]).toBe('Do I need to book?');
  });

  it('leaves out the ones already written, whatever the case or ending', () => {
    const left = starterQuestions('sv', ['  behöver jag boka tid ', 'Hur kan jag betala?!']);
    expect(left).not.toContain('Behöver jag boka tid?');
    expect(left).not.toContain('Hur kan jag betala?');
    expect(left).toContain('Vilken garanti ger ni?');
  });
});
