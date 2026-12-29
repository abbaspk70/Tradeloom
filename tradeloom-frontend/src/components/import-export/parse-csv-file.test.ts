import { describe, expect, it } from 'vitest';
import { MissingColumnsError, parseCSVFile, spreadsheetRows } from './parse-csv-file';
import type { ColumnDef } from './types';

const columns: ColumnDef[] = [
  { key: 'id', label: 'ID' },
  { key: 'name', label: 'Name', required: true },
  { key: 'serviceTemplate', label: 'Service Template', aliases: ['template'] },
];

describe('parseCSVFile', () => {
  it('matches headers by key, label or alias, ignoring case, spaces and underscores', () => {
    expect(parseCSVFile('id,NAME,Template\n1,a,t', columns)).toEqual([{ id: '1', name: 'a', serviceTemplate: 't' }]);
    expect(parseCSVFile('Service_Template,Name\nt,a', columns)).toEqual([{ name: 'a', serviceTemplate: 't' }]);
  });

  it('finds the first column of a file saved by Excel with a byte order mark', () => {
    expect(parseCSVFile('﻿ID,Name\r\n1,a\r\n', columns)).toEqual([{ id: '1', name: 'a' }]);
  });

  it('keeps a quoted line break inside its row', () => {
    expect(parseCSVFile('Name,ID\n"two\nlines",1', columns)).toEqual([{ name: 'two\nlines', id: '1' }]);
  });

  it('refuses a file without a required column', () => {
    expect(() => parseCSVFile('id\n1', columns)).toThrow(MissingColumnsError);
  });

  it('skips rows without the first required column and drops empty cells', () => {
    expect(parseCSVFile('Name,ID\n,1\na,\n', columns)).toEqual([{ name: 'a' }]);
  });

  it('keeps attr: columns under their header', () => {
    expect(parseCSVFile('Name,attr:color\na,Black', columns)).toEqual([{ name: 'a', 'attr:color': 'Black' }]);
  });

  it('returns no rows for a header-only file', () => {
    expect(parseCSVFile('Name\n', columns)).toEqual([]);
  });

  it('numbers API row errors as the spreadsheet does (header is row 1)', () => {
    expect(spreadsheetRows([{ row: 1, error: 'x' }])).toEqual([{ row: 2, error: 'x' }]);
  });
});
