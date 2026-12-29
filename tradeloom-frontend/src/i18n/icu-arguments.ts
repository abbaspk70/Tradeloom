// The values (`{name}`, `{count, plural, …}`, `{feature, select, …}`) and tags (`<link>`) an
// ICU message takes, for the tests that compare languages. The words inside a plural's or
// select's options are text, not values (`chat {chatten}` is an option), but values inside
// them count (`other {# of {total}}`).

/** The value names a message takes, each once, sorted; tags as `<name>` */
export function icuArguments(message: string): string[] {
  const found = new Set<string>();
  scan(message, 0, found);
  for (const match of message.matchAll(/<(\w+)>/g)) found.add(`<${match[1]}>`);
  return [...found].sort();
}

/** Reads text from `start` until an unmatched `}` (or the end); returns where it stopped */
function scan(text: string, start: number, found: Set<string>): number {
  let index = start;
  while (index < text.length) {
    const char = text[index];
    if (char === '}') return index;
    if (char !== '{') {
      index += 1;
      continue;
    }
    const argument = /^\{\s*(\w+)\s*(,|\})/.exec(text.slice(index));
    if (!argument) {
      index += 1;
      continue;
    }
    found.add(argument[1]);
    index += argument[0].length;
    if (argument[2] === ',') index = options(text, index, found);
  }
  return index;
}

/** A plural's or select's `type, key {body} key {body}}`: the bodies are scanned as text */
function options(text: string, start: number, found: Set<string>): number {
  let index = start;
  while (index < text.length) {
    const char = text[index];
    if (char === '}') return index + 1;
    if (char === '{') {
      index = scan(text, index + 1, found) + 1;
      continue;
    }
    index += 1;
  }
  return index;
}
