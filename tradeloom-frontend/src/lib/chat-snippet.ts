/**
 * The line a shop pastes into its website (docs/design/chatbot.md § 5): the widget script
 * from Tradeloom's address, with the shop's public key. The script calls `/api` on its
 * own origin; when this Tradeloom's API is elsewhere (local development), the line says
 * where with `data-api`.
 */
export function chatSnippet(siteOrigin: string, apiUrl: string, key: string): string {
  const api = new URL(apiUrl, siteOrigin).href.replace(/\/$/, '');
  const apiAttribute = api === `${siteOrigin}/api` ? '' : ` data-api="${api}"`;
  return `<script src="${siteOrigin}/chat-widget.js" data-key="${key}"${apiAttribute} async></script>`;
}

/** The allowed websites as the form edits them: one per line */
export const originsFromText = (text: string): string[] =>
  text
    .split(/[\s,]+/)
    .map((line) => line.trim())
    .filter(Boolean);
