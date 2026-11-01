import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { downloadPublicUrl, isPublicAddress } from './safe-download';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.5',
    '192.168.1.1',
    '169.254.169.254', // cloud metadata
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    '::ffff:10.0.0.1',
    'fd00::1',
    'fe80::1',
    'not-an-ip',
  ])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '151.101.1.1', '2606:4700::6810:85e5'])(
    'allows %s',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );
});

describe('downloadPublicUrl', () => {
  const limits = { maxBytes: 1000, timeoutMs: 2000 };

  it.each([
    'http://127.0.0.1/x.png',
    'http://localhost/x.png',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/x.png',
    'file:///etc/passwd',
    'ftp://example.com/x.png',
  ])('refuses %s', async (url) => {
    await expect(downloadPublicUrl(url, limits)).rejects.toThrow();
  });

  describe('against a local server (allowed only for these tests)', () => {
    let server: http.Server;
    let base: string;
    const onlyLocal = (address: string) => address === '127.0.0.1';

    beforeAll(async () => {
      server = http.createServer((req, res) => {
        if (req.url === '/image') {
          res.writeHead(200, { 'content-type': 'image/png; charset=binary' });
          res.end(Buffer.alloc(10));
        } else if (req.url === '/big') {
          // No Content-Length: the cap must count bytes as they arrive
          res.writeHead(200, { 'content-type': 'image/png' });
          res.write(Buffer.alloc(800));
          res.end(Buffer.alloc(800));
        } else if (req.url === '/to-metadata') {
          res.writeHead(302, { location: 'http://169.254.169.254/' });
          res.end();
        } else if (req.url === '/loop') {
          res.writeHead(302, { location: '/loop' });
          res.end();
        } else if (req.url === '/slow') {
          // Answers after the client gave up; the timer must not outlive the request
          const late = setTimeout(() => res.end('late'), 1500);
          res.on('close', () => clearTimeout(late));
        } else {
          res.writeHead(404).end();
        }
      });
      await new Promise<void>((resolve) =>
        server.listen(0, '127.0.0.1', resolve),
      );
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });

    // close() alone leaves keep-alive and aborted connections open, so the Jest
    // worker running this file could not exit cleanly
    afterAll(() => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    });

    const get = (path: string, timeoutMs = 2000) =>
      downloadPublicUrl(`${base}${path}`, {
        maxBytes: 1000,
        timeoutMs,
        isAllowedAddress: onlyLocal,
      });

    it('returns the body and the bare media type', async () => {
      const download = await get('/image');
      expect(download.body).toHaveLength(10);
      expect(download.contentType).toBe('image/png');
    });

    it('stops a body larger than the cap', async () => {
      await expect(get('/big')).rejects.toThrow(/larger than 1000 bytes/);
    });

    it('checks every redirect hop', async () => {
      await expect(get('/to-metadata')).rejects.toThrow(/not a public address/);
    });

    it('limits redirects', async () => {
      await expect(get('/loop')).rejects.toThrow(/Too many redirects/);
    });

    it('times out', async () => {
      await expect(get('/slow', 300)).rejects.toThrow(/timed out/);
    });

    it('reports a non-200 status', async () => {
      await expect(get('/missing')).rejects.toThrow(/status 404/);
    });
  });
});
