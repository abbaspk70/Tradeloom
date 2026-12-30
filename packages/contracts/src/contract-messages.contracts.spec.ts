import {
  CONTRACT_MESSAGES,
  DRAFT_MESSAGES,
  IMPORT_MESSAGES,
  draftMessage,
  contractMessage,
  importMessage,
  readContractMessage,
  readDraftMessage,
  readImportMessage,
} from './contract-messages.contracts';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import ts from 'typescript';
import { ChatLookSchema } from './chat.contracts';

// A text given as a check's message: `.regex(…, 'Use …')`, `.refine(…, { message: 'Use …' })`
const CHECKS = new Set([
  'regex',
  'refine',
  'superRefine',
  'min',
  'max',
  'length',
  'startsWith',
]);
const isText = (node: ts.Node) =>
  ts.isStringLiteral(node) ||
  ts.isNoSubstitutionTemplateLiteral(node) ||
  ts.isTemplateExpression(node);

function literalMessages(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      CHECKS.has(node.expression.name.text)
    ) {
      for (const argument of node.arguments.slice(1)) {
        const message = ts.isObjectLiteralExpression(argument)
          ? argument.properties.find(
              (property): property is ts.PropertyAssignment =>
                ts.isPropertyAssignment(property) &&
                property.name.getText(source) === 'message',
            )?.initializer
          : argument;
        if (message && isText(message)) found.push(message.getText(source));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('contract messages', () => {
  it('no schema gives its own message as a literal', () => {
    const literals = readdirSync(__dirname)
      .filter((file) => file.endsWith('.contracts.ts'))
      .filter((file) => file !== 'contract-messages.contracts.ts')
      .flatMap((file) =>
        literalMessages(join(__dirname, file)).map(
          (text) => `${file}: ${text}`,
        ),
      );
    expect(literals).toEqual([]);
  });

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

describe('import messages', () => {
  it('reads every row error back to its key and values', () => {
    for (const [key, text] of Object.entries(IMPORT_MESSAGES)) {
      const names = [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      const values = Object.fromEntries(
        names.map((name) => [name, `v-${name}`]),
      );
      const read = readImportMessage(
        importMessage(key as keyof typeof IMPORT_MESSAGES, values),
      );
      expect(read).toEqual({ key, values });
    }
  });

  it('tells a not-found apart from an ambiguous name', () => {
    expect(readImportMessage('Entity "iPhone" not found')?.key).toBe(
      'recordNotFound',
    );
    expect(
      readImportMessage(
        'Variant "Pro" matches 2: pro, pro-2; use the slug or id',
      ),
    ).toEqual({
      key: 'recordAmbiguous',
      values: {
        what: 'Variant',
        cell: 'Pro',
        count: '2',
        handles: 'pro, pro-2',
        handleName: 'slug',
      },
    });
  });
});

describe('draft messages', () => {
  it('reads every warning and reason back to its key and values', () => {
    for (const [key, text] of Object.entries(DRAFT_MESSAGES)) {
      const names = [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
      const values = Object.fromEntries(
        names.map((name) => [name, `v-${name}`]),
      );
      const read = readDraftMessage(
        draftMessage(key as keyof typeof DRAFT_MESSAGES, values),
      );
      expect(read).toEqual({ key, values });
    }
  });
});
