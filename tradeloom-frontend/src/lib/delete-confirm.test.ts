import { describe, expect, it } from 'vitest';
import { createTranslator } from 'use-intl';
import { MESSAGES } from '@/i18n/messages';
import { deleteConfirmText, deleteTakesMore, type DeleteConfirmTranslate } from './delete-confirm';

const t = (locale: 'sv' | 'en') =>
  createTranslator({ locale, messages: MESSAGES[locale], namespace: 'deleteConfirm' }) as unknown as DeleteConfirmTranslate;
const none = { entities: 0, nodes: 0, services: 0, unlinkedNodes: 0 };

describe('deleteConfirmText', () => {
  it('asks only for the record when nothing goes with it', () => {
    expect(deleteConfirmText('iPhone 15', none, t('en'), 'en-GB')).toBe('Delete “iPhone 15”?');
    expect(deleteTakesMore(none)).toBe(false);
  });

  it('names what goes with it, in the reader’s language', () => {
    const impact = { entities: 3, nodes: 0, services: 25, unlinkedNodes: 1 };
    expect(deleteConfirmText('Apple', impact, t('en'), 'en-GB')).toBe(
      'Delete “Apple”?\n\nAlso deletes 3 child entities and 25 services, and unlinks 1 page.',
    );
    expect(deleteConfirmText('Apple', impact, t('sv'), 'sv-SE')).toBe(
      'Ta bort ”Apple”?\n\nTar också bort 3 underordnade objekt och 25 tjänster och kopplar bort 1 sida.',
    );
    expect(deleteTakesMore(impact)).toBe(true);
  });

  it('lists three kinds with the language’s list words', () => {
    const impact = { entities: 1, nodes: 2, services: 1, unlinkedNodes: 0 };
    expect(deleteConfirmText('X', impact, t('sv'), 'sv-SE')).toBe(
      'Ta bort ”X”?\n\nTar också bort 1 underordnat objekt, 2 undersidor och 1 tjänst.',
    );
  });
});
