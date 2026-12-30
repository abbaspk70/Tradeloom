import { describe, expect, it } from 'vitest';
import { createTranslator } from 'use-intl';
import { API_ERRORS, CONTRACT_MESSAGES, DRAFT_MESSAGES, IMPORT_MESSAGES, IMPORT_RECORD_KINDS, contractMessage, draftMessage, importMessage, placeholdersIn } from '@tradeloom/contracts';
import { MESSAGES } from '@/i18n/messages';
import { icuArguments } from '@/i18n/icu-arguments';
import { contractText, draftText, errorCode, errorText, importErrorText, type ContractTranslate, type ErrorTranslate, type ImportTranslate } from './error-text';

const translator = (locale: 'sv' | 'en') =>
  createTranslator({ locale, messages: MESSAGES[locale], namespace: 'apiErrors' }) as ErrorTranslate;
const sv = translator('sv');
const svContract = createTranslator({ locale: 'sv', messages: MESSAGES.sv, namespace: 'contractMessages' }) as ContractTranslate;

const svImport = createTranslator({ locale: 'sv', messages: MESSAGES.sv, namespace: 'importMessages' }) as ImportTranslate;

const svDraft = createTranslator({ locale: 'sv', messages: MESSAGES.sv, namespace: 'draftMessages' }) as ImportTranslate;

describe('draftText', () => {
  it('shows a stored warning in the reader’s language, its field too', () => {
    expect(draftText(draftMessage('fieldUnchanged', { field: 'seoTitle' }), svDraft)).toBe('SEO-rubrik: oförändrad');
    expect(draftText('Price 499 → 999 (+100 %)', svDraft)).toBe('Pris 499 → 999 (+100 %)');
    expect(draftText(DRAFT_MESSAGES.pageEdited, svDraft)).toBe('Sidan ändrades efter att utkastet gjordes');
  });
});

describe('importErrorText', () => {
  it('shows a row error in the reader’s language, its record kind and inner error too', () => {
    expect(importErrorText(importMessage('recordNotFound', { what: 'Entity type', cell: 'phone' }), svImport, sv, svContract)).toBe('Objekttypen ”phone” hittades inte');
    const inner = importMessage('variantNotOfEntity', { variant: 'Pro', entity: 'iPhone 15' });
    expect(importErrorText(importMessage('serviceRow', { name: 'Skärmbyte', error: inner }), svImport, sv, svContract)).toBe(
      'Tjänsten ”Skärmbyte”: Varianten ”Pro” är inte en av varianterna för iPhone 15',
    );
  });

  it('reads an API error a row carries, and leaves other text alone', () => {
    expect(importErrorText(API_ERRORS.alreadyExists, svImport, sv, svContract)).toBe('Det finns redan en post med de här värdena');
    expect(importErrorText('Shopify said no', svImport, sv, svContract)).toBe('Shopify said no');
  });
});

describe('contractText', () => {
  it('shows a contract message in the reader’s language, with its values', () => {
    expect(contractText(CONTRACT_MESSAGES.eachQuestionOnce, svContract)).toBe('Varje fråga bara en gång');
    expect(contractText(contractMessage('onlyPlaceholders', { names: '{entity}, {price}' }), svContract)).toBe('Bara {entity}, {price}');
  });

  it('leaves any other text as it is', () => {
    expect(contractText('Something else', svContract)).toBe('Something else');
  });

  it('turns a validation answer into its messages, unknown ones with their field', () => {
    const body = {
      message: ['links: Each website once', 'name: Too small'],
      errors: [
        { field: 'links', message: CONTRACT_MESSAGES.eachWebsiteOnce },
        { field: 'name', message: 'Too small' },
      ],
    };
    expect(errorText({ status: 400, body }, sv, svContract)).toBe('Varje webbplats bara en gång; name: Too small');
  });
});

describe('errorText', () => {
  it('shows a known code in the reader’s language, with its values', () => {
    const body = { message: 'At most 5 keys work at once: revoke one first', code: 'chatKeyLimit', values: { max: 5 } };
    expect(errorText({ status: 409, body }, sv)).toBe('Högst 5 chattnycklar fungerar samtidigt: återkalla en först');
    expect(errorText({ status: 409, body }, translator('en'))).toBe('At most 5 chat keys work at once: revoke one first');
  });

  it('names a plan feature in words', () => {
    const body = { message: 'x', code: 'planLacksFeature', values: { feature: 'trade_in' } };
    expect(errorText({ status: 403, body }, sv)).toBe('Ditt paket innehåller inte inbyte');
  });

  it('names a lookup in use and what uses it, with its count', () => {
    const body = { message: 'x', code: 'deleteInUse', values: { lookup: 'entityType', count: 3, by: 'entity' } };
    expect(errorText({ status: 409, body }, sv)).toBe('Objekttypen används av 3 objekt. Flytta dem först.');
    const one = { ...body, values: { lookup: 'nodeGroup', count: 1, by: 'node' } };
    expect(errorText({ status: 409, body: one }, translator('en'))).toBe(
      'This page group is used by 1 page. Move them elsewhere first.',
    );
  });

  it('shows a server failure as a general sentence with its reference', () => {
    const body = { message: 'Internal server error', code: 'serverError' };
    expect(errorText({ status: 500, body, correlationId: 'abc' }, sv)).toBe('Något gick fel hos oss (ref abc)');
    expect(errorText({ status: 502, body: null, correlationId: 'abc' }, sv)).toBe('Något gick fel hos oss (ref abc)');
    expect(errorText({ status: 500, body, correlationId: 'abc' }, null)).toBe('Internal server error (ref abc)');
  });

  it('shows the API’s own message for an error without a code (screens not moved yet)', () => {
    expect(errorText({ status: 404, body: { message: 'Entity not found' } }, sv)).toBe('Entity not found');
    expect(errorText({ status: 400, body: { message: ['name: Required', 'slug: Too long'] } }, sv)).toBe(
      'name: Required; slug: Too long',
    );
    expect(errorText({ status: 429, body: { message: 'ThrottlerException: Too Many Requests' } }, sv)).toBe(
      'För många försök; vänta en minut och försök igen',
    );
    expect(errorText({ status: 400, body: null }, sv)).toBe('Något gick fel');
  });

  it('ignores a code this frontend does not know', () => {
    expect(errorCode({ code: 'somethingNew', message: 'x' })).toEqual({});
    expect(errorText({ status: 400, body: { code: 'somethingNew', message: 'New thing' } }, sv)).toBe('New thing');
  });
});

describe('the apiErrors messages', () => {
  type Tree = { [key: string]: string | Tree };
  it('have a text for every API error code in every language, using only the code’s values', () => {
    const problems = Object.entries(MESSAGES).flatMap(([language, messages]) => {
      const texts = (messages as unknown as Tree).apiErrors as Record<string, string>;
      return Object.entries(API_ERRORS).flatMap(([code, english]) => {
        const text = texts[code];
        if (typeof text !== 'string') return [`${language}: ${code} missing`];
        // The message's values; the English template's {name}s
        const used = icuArguments(text).filter((name) => !name.startsWith('<'));
        const known = placeholdersIn(english);
        return used.filter((name) => !known.includes(name)).map((name) => `${language}: ${code} uses {${name}}`);
      });
    });
    expect(problems).toEqual([]);
  });

  it('have a text for every contract message in every language, using only its values', () => {
    const problems = Object.entries(MESSAGES).flatMap(([language, messages]) => {
      const texts = (messages as unknown as Tree).contractMessages as Record<string, string>;
      return Object.entries(CONTRACT_MESSAGES).flatMap(([key, english]) => {
        const text = texts[key];
        if (typeof text !== 'string') return [`${language}: ${key} missing`];
        const used = icuArguments(text).filter((name) => !name.startsWith('<'));
        const known = placeholdersIn(english);
        return used.filter((name) => !known.includes(name)).map((name) => `${language}: ${key} uses {${name}}`);
      });
    });
    expect(problems).toEqual([]);
  });

  it('have a text for every import row error and record kind in every language', () => {
    const problems = Object.entries(MESSAGES).flatMap(([language, messages]) => {
      const texts = (messages as unknown as Tree).importMessages as Tree;
      const kinds = texts.kinds as Record<string, string>;
      return [
        ...Object.entries(IMPORT_MESSAGES).flatMap(([key, english]) => {
          const text = texts[key];
          if (typeof text !== 'string') return [`${language}: ${key} missing`];
          const used = icuArguments(text).filter((name) => !name.startsWith('<'));
          const known = placeholdersIn(english);
          return used.filter((name) => !known.includes(name)).map((name) => `${language}: ${key} uses {${name}}`);
        }),
        ...Object.keys(IMPORT_RECORD_KINDS).filter((kind) => typeof kinds?.[kind] !== 'string').map((kind) => `${language}: kind ${kind} missing`),
      ];
    });
    expect(problems).toEqual([]);
  });

  it('have a text for every draft warning and reason in every language', () => {
    const problems = Object.entries(MESSAGES).flatMap(([language, messages]) => {
      const texts = (messages as unknown as Tree).draftMessages as Tree;
      return Object.entries(DRAFT_MESSAGES).flatMap(([key, english]) => {
        const text = texts[key];
        if (typeof text !== 'string') return [`${language}: ${key} missing`];
        const used = icuArguments(text).filter((name) => !name.startsWith('<'));
        const known = placeholdersIn(english);
        return used.filter((name) => !known.includes(name)).map((name) => `${language}: ${key} uses {${name}}`);
      });
    });
    expect(problems).toEqual([]);
  });
});
