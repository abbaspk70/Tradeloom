import DOMPurify from 'dompurify';

/**
 * Stored HTML (a page's description, a service type's template) as the dashboard may show it:
 * scripts, event handlers (`onerror=`), `javascript:` links, frames and forms removed. The HTML
 * comes from imports, the store and connected apps' drafts, and the dashboard keeps its session
 * in localStorage, so it is never rendered as it is (root CLAUDE.md → Known Debt, Security).
 * On the server there is no DOM to clean with: nothing until the browser renders it.
 */
export function safeHtml(html: string): string {
  if (!DOMPurify.isSupported) return '';
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['form', 'input', 'button', 'textarea', 'select', 'style'],
  });
}
