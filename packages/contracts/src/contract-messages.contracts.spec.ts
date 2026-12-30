import {
  CONTRACT_MESSAGES,
  contractMessage,
  readContractMessage,
} from './contract-messages.contracts';
import { ChatLookSchema } from './chat.contracts';

describe('contract messages', () => {
  it('reads every message back to its key', () => {
    for (const [key, text] of Object.entries(CONTRACT_MESSAGES)) {
      const filled = contractMessage(key as keyof typeof CONTRACT_MESSAGES, {
        names: '{a}, {b}',
      });
      expect(readContractMessage(filled)?.key).toBe(key);
      if (!text.includes('{')) expect(filled).toBe(text);
    }
  });

  it('reads the values of a message with placeholders', () => {
    expect(readContractMessage('Only {entity}, {price}')).toEqual({
      key: 'onlyPlaceholders',
      values: { names: '{entity}, {price}' },
    });
  });

  it('knows nothing else', () => {
    expect(
      readContractMessage('Too small: expected string to have >=1 characters'),
    ).toBeNull();
  });

  it('is what a schema answers', () => {
    const result = ChatLookSchema.safeParse({ color: 'red' });
    const messages = result.success
      ? []
      : result.error.issues.map((issue) => issue.message);
    expect(messages).toContain(CONTRACT_MESSAGES.colour);
  });
});
