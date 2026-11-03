import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';

// What the compiler cannot check: that a handler's @MessagePattern and its payload type
// name the same pattern, and that no code bypasses the typed helpers.
const ROOT = join(__dirname, '../../../..');
const SOURCE_DIRS = ['apps', 'libs'].map((dir) => join(ROOT, dir));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' ? [] : sourceFiles(path);
    }
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

interface Handler {
  file: string;
  pattern: string;
  payloadType?: string;
}

function handlersIn(file: string): Handler[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const handlers: Handler[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isMethodDeclaration(node)) {
      const decorator = ts
        .getDecorators(node)
        ?.find(
          (d) =>
            ts.isCallExpression(d.expression) &&
            d.expression.expression.getText() === 'MessagePattern',
        );
      if (decorator && ts.isCallExpression(decorator.expression)) {
        const payload = node.parameters.find((p) =>
          ts
            .getDecorators(p)
            ?.some((d) => d.expression.getText() === 'Payload()'),
        );
        handlers.push({
          file: file.slice(ROOT.length + 1),
          pattern: decorator.expression.arguments[0].getText(),
          payloadType: payload?.type?.getText().replace(/\s+/g, ''),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return handlers;
}

const files = SOURCE_DIRS.flatMap(sourceFiles);
const handlers = files.flatMap(handlersIn);

describe('TCP message contracts', () => {
  // A floor, not a count: it fails when the scan stops finding handlers (198 on 2026-11-03)
  it('finds the handlers', () => {
    expect(handlers.length).toBeGreaterThan(150);
  });

  it('declares every handler payload as MessagePayload of its own pattern', () => {
    const mismatched = handlers
      .filter(
        (h) =>
          h.payloadType !== undefined &&
          h.payloadType !== `MessagePayload<typeof${h.pattern}>`,
      )
      .map((h) => `${h.file}: ${h.pattern} has payload ${h.payloadType}`);
    expect(mismatched).toEqual([]);
  });

  it('uses MESSAGE_PATTERNS for every handler', () => {
    const inline = handlers
      .filter((h) => !h.pattern.startsWith('MESSAGE_PATTERNS.'))
      .map((h) => `${h.file}: ${h.pattern}`);
    expect(inline).toEqual([]);
  });

  it('sends only through sendMessage / message$', () => {
    const untyped = files
      .filter((file) => !file.endsWith('message-payloads.ts'))
      .filter((file) => /\.send(<[^>]*>)?\(/.test(readFileSync(file, 'utf8')))
      .map((file) => file.slice(ROOT.length + 1));
    expect(untyped).toEqual([]);
  });
});
