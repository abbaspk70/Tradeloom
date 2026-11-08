import { describe, expect, it } from 'vitest';
import { generateCSV, parseCSV } from './csv';

describe('parseCSV', () => {
  it('reads quoted cells with commas, doubled quotes and line breaks', () => {
    expect(parseCSV('a,b\n"x, y","say ""hi""\nnext line"')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"\nnext line'],
    ]);
  });

  it('reads back what generateCSV writes', () => {
    const rows = [['<p>a, "b"</p>\n<p>c</p>', '', 'ö']];
    expect(parseCSV(generateCSV(['html', 'empty', 'text'], rows))).toEqual([['html', 'empty', 'text'], ...rows]);
  });

  it('accepts a byte order mark, CRLF line ends and blank lines', () => {
    expect(parseCSV('﻿ID,Name\r\n1,a\r\n\r\n2,b\r\n')).toEqual([
      ['ID', 'Name'],
      ['1', 'a'],
      ['2', 'b'],
    ]);
  });

  it('reads semicolon files (Swedish Excel) and keeps commas in their cells', () => {
    expect(parseCSV('Name;Price\nSkärm;1499,50')).toEqual([
      ['Name', 'Price'],
      ['Skärm', '1499,50'],
    ]);
  });

  it('keeps a comma file a comma file when a cell holds a semicolon', () => {
    expect(parseCSV('"a;b",c\n1,2')).toEqual([
      ['a;b', 'c'],
      ['1', '2'],
    ]);
  });
});
