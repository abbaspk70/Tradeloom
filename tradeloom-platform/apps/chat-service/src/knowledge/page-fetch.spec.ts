import {
  decode,
  fetchPage,
  isPublicAddress,
  PageReadError,
  statusError,
  fitsAccept,
} from './page-fetch';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.5',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::',
    '::ffff:127.0.0.1',
    'fd00::1',
    'fe80::1',
    'not an address',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each([
    '93.184.215.14',
    '2606:2800:21f:cb07:6820:80da:af6b:8b2c',
    '::ffff:8.8.8.8',
  ])('allows %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe('fetchPage', () => {
  const anyOrigin = () => true;

  it('refuses before connecting: http, another website, a private IP, a user name', async () => {
    const reasons = await Promise.all(
      [
        ['http://a.se/', anyOrigin],
        ['https://b.se/', (origin: string) => origin === 'https://a.se'],
        ['https://127.0.0.1/', anyOrigin],
        ['https://[::1]/', anyOrigin],
        ['https://user:pw@a.se/', anyOrigin],
      ].map(([url, allowed]) =>
        fetchPage(url as string, allowed as () => boolean, 'html').catch(
          (error: unknown) => error,
        ),
      ),
    );
    expect(reasons.every((reason) => reason instanceof PageReadError)).toBe(
      true,
    );
    expect(
      (reasons as PageReadError[]).map((reason) => reason.message),
    ).toEqual([
      'Only https addresses are read',
      'https://b.se is not one of your website addresses (Chat → Settings)',
      '127.0.0.1 is not a public address',
      '::1 is not a public address',
      'Addresses with a user name are not read',
    ]);
  });

  it('refuses a name that resolves to a local address', async () => {
    await expect(
      fetchPage('https://localhost/', anyOrigin, 'html'),
    ).rejects.toThrow('localhost is not a public address');
  });
});

describe('decode', () => {
  it('reads the declared character set, UTF-8 otherwise', () => {
    expect(
      decode(Buffer.from([0xe5, 0xe4, 0xf6]), 'text/html; charset=iso-8859-1'),
    ).toBe('åäö');
    expect(decode(Buffer.from('åäö'), 'text/html')).toBe('åäö');
    expect(decode(Buffer.from('åäö'), 'text/html; charset=nonsense')).toBe(
      'åäö',
    );
  });
});

describe('statusError', () => {
  it('names a Cloudflare refusal and what the shop can do, and keeps the last text', () => {
    const error = statusError(403, { server: 'cloudflare', 'cf-ray': 'x' });
    expect(error.message).toMatch(
      /^The website's firewall \(Cloudflare\) refused the reader \(it answered 403\)/,
    );
    expect(error.message).toMatch(/user agent "\w+Chat"$/);
    expect(error.passing).toBe(true);
  });

  it('gives any other status as it is', () => {
    const notFound = statusError(404, { server: 'cloudflare' });
    expect(notFound.message).toBe('The website answered 404');
    expect(notFound.passing).toBe(false);
    expect(statusError(403, { server: 'nginx' }).message).toBe(
      'The website answered 403',
    );
    expect(statusError(503, {}).passing).toBe(true);
  });
});

describe('fitsAccept', () => {
  it('takes what servers send a CSV file as, never a web page', () => {
    for (const kind of [
      'text/csv',
      'text/plain',
      'application/octet-stream',
      '',
    ]) {
      expect(fitsAccept('csv', kind)).toBe(true);
    }
    expect(fitsAccept('csv', 'text/html')).toBe(false);
    expect(fitsAccept('html', 'text/csv')).toBe(false);
  });
});
