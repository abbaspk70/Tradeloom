import {
  ChatPriceListProblemSchema,
  isPublishedSheetCsv,
} from './chat-price-list.contracts';

describe('isPublishedSheetCsv', () => {
  it('takes a sheet published as CSV, not its own address or another format', () => {
    const yes = (url: string) => isPublishedSheetCsv(new URL(url));
    expect(
      yes(
        'https://docs.google.com/spreadsheets/d/e/2PACX-1vQ_abc/pub?gid=0&single=true&output=csv',
      ),
    ).toBe(true);
    expect(
      yes('https://docs.google.com/spreadsheets/d/e/2PACX/pub?output=csv'),
    ).toBe(true);
    expect(yes('https://docs.google.com/spreadsheets/d/abc/edit#gid=0')).toBe(
      false,
    );
    expect(yes('https://docs.google.com/spreadsheets/d/e/2PACX/pubhtml')).toBe(
      false,
    );
    expect(
      yes('https://docs.google.com/spreadsheets/d/e/2PACX/pub?output=xlsx'),
    ).toBe(false);
    expect(
      yes('https://sheets.example/spreadsheets/d/e/2PACX/pub?output=csv'),
    ).toBe(false);
  });
});

describe('ChatPriceListProblemSchema', () => {
  it("reads each kind, the file's problems as the import names them", () => {
    expect(
      ChatPriceListProblemSchema.parse({
        kind: 'file',
        count: 3,
        problems: [{ problem: 'notANumber', row: 2, value: 'x' }],
      }),
    ).toBeTruthy();
    expect(
      ChatPriceListProblemSchema.safeParse({ kind: 'wouldRemove', removing: 1 })
        .success,
    ).toBe(false);
  });
});
