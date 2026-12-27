// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { safeHtml } from './safe-html';

describe('safeHtml', () => {
  it('keeps the formatting a description uses', () => {
    const html = '<h2>Skärmbyte</h2><p>Pris <strong>1 990 kr</strong></p><ul><li>12 månader</li></ul><a href="https://shop.se/x">Läs mer</a><img src="https://res.cloudinary.com/x.png" alt="Skärm">';
    expect(safeHtml(html)).toBe(html);
  });

  it('removes scripts, event handlers and javascript: links', () => {
    const cleaned = safeHtml(
      '<p>Hej</p><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">x</a><svg onload="alert(4)"></svg>',
    );
    expect(cleaned).toContain('<p>Hej</p>');
    expect(cleaned).not.toMatch(/script|onerror|onload|javascript:|alert/);
  });

  it('removes frames, forms and styles', () => {
    const cleaned = safeHtml(
      '<iframe src="https://evil.example"></iframe><form action="https://evil.example"><input name="password"><button>Log in</button></form><style>body{display:none}</style><p>ok</p>',
    );
    // The tags go; their plain text may stay, which is harmless
    expect(cleaned).toContain('<p>ok</p>');
    expect(cleaned).not.toMatch(/<(iframe|form|input|button|style)\b|evil\.example|display:none/);
  });
});
