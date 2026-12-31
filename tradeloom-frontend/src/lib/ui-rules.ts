// The UI rules the code can check (docs/design/ui-rules.md → The check): raw elements a
// screen must take from components/ui, and colours written outside the theme. ui-rules.test.ts
// counts them in every file and compares the counts with ui-rules.exceptions.json, which
// may only shrink.

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const COLOUR_UTILITIES =
  'bg|text|border(?:-[xytrblse])?|ring|ring-offset|outline|divide|from|via|to|fill|stroke|placeholder|accent|caret|decoration|shadow';

export const UI_RULES = {
  /** <input>, <select>, <textarea>: components/ui's Input, Select, Textarea, Checkbox, … */
  field: /<(?:input|select|textarea)\b/g,
  /** <table>: components/ui's DataTable (or Table for a small fixed one) */
  table: /<table\b/g,
  /** <button>: components/ui's Button */
  button: /<button\b/g,
  /** A home-made overlay: components/ui's Dialog, AlertDialog, Sheet */
  overlay: /\bfixed inset-0\b/g,
  /** A colour outside the theme: Tailwind's palette, white or black, or an arbitrary colour */
  colour: new RegExp(
    `(?<![\\w-])(?:[a-z-]+:)*(?:${COLOUR_UTILITIES})-(?:(?:${PALETTE})-\\d{2,3}|white|black|\\[(?:#|rgb|hsl|oklch|color)[^\\]]*\\])(?![\\w-])`,
    'g',
  ),
} as const;

export type UiRule = keyof typeof UI_RULES;
export type UiRuleCounts = Partial<Record<UiRule, number>>;

/** Rules that apply inside components/ui, where the raw elements are wrapped */
const UI_FOLDER_RULES: readonly UiRule[] = ['colour'];

/** How often a file breaks each rule; a rule it keeps is left out */
export function countUiRuleBreaks(source: string, inUiFolder: boolean): UiRuleCounts {
  const counts: UiRuleCounts = {};
  for (const rule of Object.keys(UI_RULES) as UiRule[]) {
    if (inUiFolder && !UI_FOLDER_RULES.includes(rule)) continue;
    const found = source.match(UI_RULES[rule])?.length ?? 0;
    if (found > 0) counts[rule] = found;
  }
  return counts;
}

/**
 * What is wrong when a file's counts differ from its allowed ones: more is a new break,
 * fewer means the exceptions file is lowered in the same change (the list only shrinks)
 */
export function compareUiRuleCounts(file: string, found: UiRuleCounts, allowed: UiRuleCounts = {}): string[] {
  const problems: string[] = [];
  for (const rule of Object.keys(UI_RULES) as UiRule[]) {
    const now = found[rule] ?? 0;
    const before = allowed[rule] ?? 0;
    if (now > before) {
      problems.push(`${file}: ${now - before} new ${rule} break(s) (${now}, allowed ${before}) — see docs/design/ui-rules.md`);
    } else if (now < before) {
      problems.push(`${file}: ${rule} is down to ${now} — lower it in ui-rules.exceptions.json (was ${before})`);
    }
  }
  return problems;
}
