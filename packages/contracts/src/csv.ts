/**
 * CSV reading shared by the dashboard (a file the user chooses) and chat-service (a shop's
 * price list read from a link, docs/design/chatbot.md L6): one reader, so a file reads the
 * same in both.
 */

/**
 * Rows of a CSV file. Quoted cells may hold commas, doubled quotes and line breaks (the
 * export writes them that way). Accepts what spreadsheet programs save: a UTF-8 byte
 * order mark, CRLF line ends, and a semicolon separator (Swedish Excel), detected from
 * the header line.
 */
export function parseCSV(text: string): string[][] {
  const content = text.replace(/^\uFEFF/, '');
  const separator = detectSeparator(content);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (inQuotes) {
      if (char === '"' && content[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === separator) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && content[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);
  // Blank lines (also the one after a final line break) are not rows
  return rows.filter((cells) => cells.some((value) => value.trim()));
}

// The separator the header line uses outside quotes: a comma unless it has only semicolons
function detectSeparator(content: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;
  for (const char of content) {
    if (char === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (char === '\n' || char === '\r')) break;
    else if (!inQuotes && char === ',') commas++;
    else if (!inQuotes && char === ';') semicolons++;
  }
  return semicolons > commas ? ';' : ',';
}

/** Normalizes a header string: lowercase, strips whitespace and underscores. */
export function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[\s_]/g, '');
}
