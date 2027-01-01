import {
  MAX_PARTS,
  PART_LENGTH,
  decodeEntities,
  footerText,
  pageAddress,
  pageText,
  sitemapUrls,
  textParts,
  withHomeFooter,
} from './page-text';

describe('pageText', () => {
  const page = `<!doctype html><html><head>
    <title>Frakt &amp; retur – PhoneNeed</title>
    <style>.x{color:red}</style><script>var secret = "no";</script>
  </head><body>
    <header><a href="/">Hem</a></header>
    <nav><ul><li>Reparationer</li><li>Köp</li></ul></nav>
    <main>
      <h1>Frakt och retur</h1>
      <p>Vi skickar  inom <strong>1–2</strong> dagar.</p>
      <!-- a comment -->
      <ul><li>Fri frakt över 499&nbsp;kr</li><li>Retur inom 14 dagar</li></ul>
      <form><label>Nyhetsbrev</label></form>
      <svg><text>icon</text></svg>
    </main>
    <footer>© PhoneNeed</footer>
  </body></html>`;

  it('takes the title and the main text, without scripts, styles, navigation or the frame', () => {
    expect(pageText(page)).toEqual({
      title: 'Frakt & retur – PhoneNeed',
      text: 'Frakt och retur\nVi skickar inom 1–2 dagar.\nFri frakt över 499 kr\nRetur inom 14 dagar',
    });
  });

  it('uses the body without header, nav and footer when there is no main', () => {
    const { title, text } = pageText(
      '<body><header>Logo</header><h1>Om oss</h1><div>Sedan 2010.</div><footer>Adress</footer></body>',
    );
    expect(title).toBe('Om oss');
    expect(text).toBe('Om oss\nSedan 2010.');
  });

  it('marks a struck-through old price, so it is not read as part of the price', () => {
    // teknikpunkten.se: the price in red, the price before the sale in a line-through class
    expect(
      pageText(
        '<main><span>iPhone Glasbyte baksida</span><div class="flex gap-4"><span class="text-lg text-red-500">1250 kr</span> <span class="text-lg line-through">1750 kr</span></div></main>',
      ).text,
    ).toBe(
      'iPhone Glasbyte baksida\n1250 kr [struck through, no longer valid: 1750 kr]',
    );
    // WooCommerce: <del> around the old amount, <ins> around the new one
    expect(
      pageText(
        '<main><p><del aria-hidden="true"><span class="amount"><bdi>1&nbsp;999&nbsp;kr</bdi></span></del> <ins><bdi>1&nbsp;499&nbsp;kr</bdi></ins></p><p><s>Gammal text</s> Ny text</p></main>',
      ).text,
    ).toBe(
      '[struck through, no longer valid: 1 999 kr] 1 499 kr\n[struck through, no longer valid: Gammal text] Ny text',
    );
  });

  it('has no title and no text for an empty page', () => {
    expect(pageText('<html><body><script>x</script></body></html>')).toEqual({
      title: null,
      text: '',
    });
  });
});

describe('decodeEntities', () => {
  it('decodes named and numeric references and keeps unknown ones', () => {
    expect(decodeEntities('&auml;&#229;&#xF6; &lt;b&gt; &foo; &#0;')).toBe(
      'äåö <b> &foo; ',
    );
  });
});

describe('textParts', () => {
  it('keeps a short text in one part', () => {
    expect(textParts('a\nb')).toEqual(['a\nb']);
  });

  it('splits between lines, a long line between words, and stops at MAX_PARTS', () => {
    const line = 'ord '.repeat(400).trim(); // 1599 characters
    const parts = textParts(`${line}\nslut`);
    expect(parts.every((part) => part.length <= PART_LENGTH)).toBe(true);
    expect(parts.join(' ').replace(/\n/g, ' ')).toBe(`${line} slut`);
    const long = Array.from({ length: 200 }, () => 'x'.repeat(500)).join('\n');
    expect(textParts(long)).toHaveLength(MAX_PARTS);
  });
});

describe('sitemapUrls', () => {
  it('reads the pages of a urlset', () => {
    expect(
      sitemapUrls(
        '<?xml version="1.0"?><urlset><url><loc>https://a.se/</loc></url><url><loc> https://a.se/x?a=1&amp;b=2 </loc></url></urlset>',
      ),
    ).toEqual({
      pages: ['https://a.se/', 'https://a.se/x?a=1&b=2'],
      sitemaps: [],
    });
  });

  it('reads the sitemaps of a sitemap index', () => {
    expect(
      sitemapUrls(
        '<sitemapindex><sitemap><loc><![CDATA[https://a.se/pages.xml]]></loc></sitemap></sitemapindex>',
      ),
    ).toEqual({ pages: [], sitemaps: ['https://a.se/pages.xml'] });
  });
});

describe('pageAddress', () => {
  it('drops the fragment', () => {
    expect(pageAddress('https://a.se/frakt#retur')).toBe('https://a.se/frakt');
  });
});

describe('footerText and withHomeFooter', () => {
  const home = `<html><body><header>Meny</header>
    <main><h1>Välkommen</h1><p>Vi lagar telefoner.</p></main>
    <footer><p>Öppettider</p><p>Mån–Fre 10–18</p><p>Lör–Sön 11–16</p>
      <form><label>Nyhetsbrev</label></form><script>x()</script></footer>
  </body></html>`;

  it("reads the site's last footer without its form or scripts", () => {
    expect(footerText(home)).toBe('Öppettider\nMån–Fre 10–18\nLör–Sön 11–16');
    expect(
      footerText(
        '<article><footer>Skriven av</footer></article><footer>Adress</footer>',
      ),
    ).toBe('Adress');
    expect(footerText('<main>Inget</main>')).toBe('');
  });

  it('keeps the footer once, on the home page only', () => {
    const text = pageText(home).text;
    expect(withHomeFooter('https://shop.example/', text, home)).toBe(
      "Välkommen\nVi lagar telefoner.\nThe site's footer:\nÖppettider\nMån–Fre 10–18\nLör–Sön 11–16",
    );
    expect(withHomeFooter('https://shop.example/om-oss', text, home)).toBe(
      text,
    );
    // A page whose own text already holds it
    const plain =
      '<body><p>Hej</p><p>Adress 1</p><footer>Adress 1</footer></body>';
    expect(
      withHomeFooter('https://shop.example/', 'Hej\nAdress 1', plain),
    ).toBe('Hej\nAdress 1');
  });

  it('keeps room for the footer on a long home page, so its parts keep it', () => {
    const html = `<main>${Array.from({ length: 40 }, () => `<p>${'a'.repeat(1000)}</p>`).join('')}</main><footer>Lör 11–16</footer>`;
    const text = withHomeFooter(
      'https://shop.example/',
      pageText(html).text,
      html,
    );
    expect(text.length).toBeLessThanOrEqual(MAX_PARTS * PART_LENGTH);
    const parts = textParts(text);
    expect(parts.at(-1)).toContain('Lör 11–16');
  });
});
