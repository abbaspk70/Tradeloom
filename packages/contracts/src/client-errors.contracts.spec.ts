import {
  ClientErrorReportSchema,
  scrubClientErrorPath,
  scrubClientErrorText,
} from './client-errors.contracts';

describe('client error reports', () => {
  it('scrub emails, queries, ids and long numbers out of a message', () => {
    expect(
      scrubClientErrorText(
        'Failed to load https://x.test/api/chat/leads?search=anna@example.se#top for anna@example.se, phone 070-123 45 67, lead 3f2b8c1e-1d2a-4b3c-9d8e-7f6a5b4c3d2e',
      ),
    ).toBe(
      'Failed to load <site>/api/chat/leads for <address>, phone <number>, lead <id>',
    );
  });

  it('leave no link in a message, only the path', () => {
    expect(
      scrubClientErrorText('Sign in again at https://evil.example/login now'),
    ).toBe('Sign in again at <site>/login now');
  });

  it('keep short numbers and cut long messages', () => {
    expect(scrubClientErrorText('Status 500 at line 42')).toBe(
      'Status 500 at line 42',
    );
    expect(scrubClientErrorText('x'.repeat(400))).toHaveLength(300);
  });

  it('take the query, hash and ids off a path', () => {
    expect(
      scrubClientErrorPath(
        '/content-drafts/chat/3f2b8c1e-1d2a-4b3c-9d8e-7f6a5b4c3d2e?tab=x#y',
      ),
    ).toBe('/content-drafts/chat/:id');
  });

  it('leave no address, name or long number in a path, and pass the schema', () => {
    for (const [raw, clean] of [
      ['/anna.svensson@example.se/0701234567', '/:value/:number'],
      ['/chat/Anna%20Svensson', '/chat/:value'],
      ['/integrations/shopify/clx1abc2', '/integrations/shopify/clx1abc2'],
      ['/', '/'],
    ]) {
      const path = scrubClientErrorPath(raw);
      expect(path).toBe(clean);
      expect(
        ClientErrorReportSchema.safeParse({ kind: 'error', message: 'x', path })
          .success,
      ).toBe(true);
    }
  });

  it('accept a report and refuse a path with a query or unknown fields', () => {
    const report = { kind: 'error', message: 'boom', path: '/chat/leads' };
    expect(ClientErrorReportSchema.safeParse(report).success).toBe(true);
    expect(
      ClientErrorReportSchema.safeParse({ ...report, path: '/x?email=a' })
        .success,
    ).toBe(false);
    expect(
      ClientErrorReportSchema.safeParse({ ...report, path: '/a@b.se' }).success,
    ).toBe(false);
    expect(
      ClientErrorReportSchema.safeParse({ ...report, userAgent: 'x' }).success,
    ).toBe(false);
  });
});
