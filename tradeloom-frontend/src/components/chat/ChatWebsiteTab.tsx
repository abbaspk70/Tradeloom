'use client';

import { useEffect, useState } from 'react';
import { MAX_ACTIVE_CHAT_KEYS } from '@tradeloom/contracts';
import { API_URL, chatApi } from '@/lib/api';
import { chatSnippet } from '@/lib/chat-snippet';
import type { ChatKey } from '@/types';
import { Button, Card, CardHeader } from '@/components/ui';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString();

/**
 * The line to paste into the shop's website and the chat keys behind it (docs/design/
 * chatbot.md § 5). A key is public, it is in every page; a new one replaces an old one
 * by pasting the new line, then revoking the old key.
 */
export function ChatWebsiteTab({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
  const [keys, setKeys] = useState<ChatKey[] | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getKeys(token)
      .then((list) => {
        if (!cancelled) setKeys(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : 'The chat keys could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload]);

  const run = (action: (token: string) => Promise<unknown>, failure: string) => {
    const token = getToken();
    if (!token) return;
    setBusy(true);
    action(token)
      .then(() => setReload((n) => n + 1))
      .catch((err: unknown) => onError(err instanceof Error ? err.message : failure))
      .finally(() => setBusy(false));
  };

  if (!keys) return <p className="text-sm text-gray-500">Loading…</p>;

  const working = keys.filter((key) => !key.revokedAt);
  const newest = working[0];
  const snippet = newest ? chatSnippet(window.location.origin, API_URL, newest.key) : null;

  const copy = () => {
    if (!snippet) return;
    navigator.clipboard
      .writeText(snippet)
      .then(() => setCopied(true))
      .catch(() => onError('Copying failed; select the line and copy it'));
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Add the chat to your website"
          description="Paste this line into every page of your website, just before </body> (on Shopify: the theme's theme.liquid). The chat appears when it is switched on and the website is one of the allowed ones in Settings."
        />
        {snippet ? (
          <div className="mt-4 space-y-2">
            <pre className="whitespace-pre-wrap break-all rounded-md bg-gray-900 p-4 text-xs text-gray-100">{snippet}</pre>
            <div className="flex items-center gap-3">
              <Button size="sm" onClick={copy}>
                Copy
              </Button>
              {copied && <span className="text-sm text-green-700">Copied</span>}
            </div>
          </div>
        ) : (
          <div className="mt-4 flex items-center gap-3">
            <p className="text-sm text-gray-600">Make a chat key first; the line is built from it.</p>
            <Button size="sm" disabled={busy} onClick={() => run(chatApi.createKey, 'The key could not be made')}>
              Make a key
            </Button>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Chat keys"
          description={`A key names your shop's chat and grants nothing else. To replace one: make a new key, paste the new line, then revoke the old key. At most ${MAX_ACTIVE_CHAT_KEYS} work at once.`}
          actions={
            working.length > 0 && working.length < MAX_ACTIVE_CHAT_KEYS ? (
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(chatApi.createKey, 'The key could not be made')}>
                New key
              </Button>
            ) : undefined
          }
        />
        {keys.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500">No keys yet.</p>
        ) : (
          <table className="mt-4 min-w-full divide-y divide-gray-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-gray-500">
                <th className="py-2 pr-4">Key</th>
                <th className="py-2 pr-4">Made</th>
                <th className="py-2 pr-4">State</th>
                <th className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {keys.map((key) => (
                <tr key={key.id}>
                  <td className="py-2 pr-4 font-mono text-xs">{key.key}</td>
                  <td className="py-2 pr-4">{formatDate(key.createdAt)}</td>
                  <td className="py-2 pr-4">
                    {key.revokedAt ? (
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">Revoked {formatDate(key.revokedAt)}</span>
                    ) : key.id === newest?.id ? (
                      <span className="rounded bg-green-50 px-2 py-0.5 text-xs text-green-700">Working, in the line above</span>
                    ) : (
                      <span className="rounded bg-green-50 px-2 py-0.5 text-xs text-green-700">Working</span>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {!key.revokedAt && (
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => {
                          if (confirm('Revoke this key? Websites with a line using it stop showing the chat at once.')) {
                            run((token) => chatApi.revokeKey(token, key.id), 'The key could not be revoked');
                          }
                        }}
                      >
                        Revoke
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
