import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import exceptions from '../../ui-rules.exceptions.json';
import { compareUiRuleCounts, countUiRuleBreaks, type UiRuleCounts } from './ui-rules';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(ROOT, 'src');
const ALLOWED = exceptions.files as Record<string, UiRuleCounts>;
// Where raw elements are wrapped: the new components and the old ones until no screen uses them
const WRAPPER_FOLDERS = ['src/components/ui/', 'src/components/legacy/'];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('countUiRuleBreaks', () => {
  it('counts raw fields, tables, buttons and overlays', () => {
    const source = '<input id="a" /><select><option/></select><textarea/><table><button><div className="fixed inset-0">';
    expect(countUiRuleBreaks(source, false)).toEqual({ field: 3, table: 1, button: 1, overlay: 1 });
  });

  it('counts palette, white, black and arbitrary colours, with variants and opacity', () => {
    const source = 'className="bg-blue-600 hover:bg-blue-700 text-white/80 dark:border-gray-200 border-t-red-500 focus:ring-[#0e6e66] bg-black"';
    expect(countUiRuleBreaks(source, false)).toEqual({ colour: 7 });
  });

  it('leaves theme colours, opacity utilities, components and other words alone', () => {
    const source =
      'className="bg-background text-muted-foreground border-border bg-primary text-primary-foreground ring-ring bg-opacity-50 text-sm" <Input /> <Table> <Button> <tableRow> const inputs = 1; "Red-500 text"';
    expect(countUiRuleBreaks(source, false)).toEqual({});
  });

  it('inside components/ui only colours count', () => {
    expect(countUiRuleBreaks('<input className="bg-gray-100" /><table><button>', true)).toEqual({ colour: 1 });
  });
});

describe('compareUiRuleCounts', () => {
  it('passes the same counts', () => {
    expect(compareUiRuleCounts('a.tsx', { field: 2 }, { field: 2 })).toEqual([]);
  });

  it('fails on a new break, also in a file without exceptions', () => {
    expect(compareUiRuleCounts('a.tsx', { field: 3 }, { field: 2 })[0]).toContain('1 new field break');
    expect(compareUiRuleCounts('b.tsx', { table: 1 })[0]).toContain('1 new table break');
  });

  it('fails until a smaller count is written down, so the list only shrinks', () => {
    expect(compareUiRuleCounts('a.tsx', {}, { colour: 4 })[0]).toContain('down to 0');
  });
});

describe('the UI rules in the code (docs/design/ui-rules.md → The check)', () => {
  const files = sourceFiles(SRC).map((path) => relative(ROOT, path).split('\\').join('/'));

  it('no file breaks a rule more often than ui-rules.exceptions.json allows', () => {
    const problems = files.flatMap((file) => {
      const found = countUiRuleBreaks(readFileSync(join(ROOT, file), 'utf8'), WRAPPER_FOLDERS.some((folder) => file.startsWith(folder)));
      return compareUiRuleCounts(file, found, ALLOWED[file]);
    });
    expect(problems).toEqual([]);
  });

  it('every exception names a file that exists', () => {
    expect(Object.keys(ALLOWED).filter((file) => !files.includes(file))).toEqual([]);
  });
});
