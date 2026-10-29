import { readFileSync } from 'fs';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { generateRecords, DEFAULT_SCHEMA, OUTPUT } =
  require('../scripts/generate-records.cjs') as {
    generateRecords: (schema: string) => string;
    DEFAULT_SCHEMA: string;
    OUTPUT: string;
  };

describe('records.generated.ts', () => {
  it('is up to date with tradeloom-platform/prisma/schema.prisma (run `npm run contracts:generate`)', () => {
    const expected = generateRecords(readFileSync(DEFAULT_SCHEMA, 'utf8'));
    expect(readFileSync(OUTPUT, 'utf8')).toBe(expected);
  });

  it('never exposes secrets', () => {
    const generated = readFileSync(OUTPUT, 'utf8');
    expect(generated).not.toMatch(
      /RefreshTokenRecord|PasswordResetTokenRecord/,
    );
    const user = generated.slice(generated.indexOf('UserRecordSchema'));
    expect(user.slice(0, user.indexOf('});'))).not.toContain('password');
  });
});
