'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAT_MESSAGE_MAX_LENGTH } from '@tradeloom/contracts';
import { chatApi } from '@/lib/api';
import { Button, Card, CardHeader } from '@/components/ui';
import { BotReply } from './BotReply';

interface Line {
  kind: 'visitor' | 'bot' | 'note' | 'error';
  text: string;
}

/**
 * Try it (docs/design/chatbot.md, screens): the shop asks its own bot inside Tradeloom,
 * answered exactly as on the website (switched on or not), so it can test before pasting
 * the line. Every answer counts in the month's usage. Where the website would show the
 * contact form, a note says so.
 */
export function ChatTryTab({ getToken }: { getToken: () => string | null }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines]);

  const send = () => {
    const token = getToken();
    const text = message.trim();
    if (!token || !text || busy) return;
    setMessage('');
    setBusy(true);
    setLines((current) => [...current, { kind: 'visitor', text }]);
    chatApi
      .tryMessage(token, { message: text, conversationId })
      .then((reply) => {
        setConversationId(reply.conversationId);
        const added: Line[] = [];
        if (reply.reply) added.push({ kind: 'bot', text: reply.reply });
        if (reply.limit === 'conversation') added.push({ kind: 'note', text: 'The conversation reached its limit of messages.' });
        if (reply.limit === 'allowance') added.push({ kind: 'note', text: "This month's messages are used up." });
        if (reply.handOff) added.push({ kind: 'note', text: 'On the website the visitor now sees the contact form.' });
        setLines((current) => [...current, ...added]);
      })
      .catch((err: unknown) => {
        setLines((current) => [
          ...current,
          { kind: 'error', text: err instanceof Error ? err.message : 'The bot could not answer' },
        ]);
      })
      .finally(() => setBusy(false));
  };

  const restart = () => {
    setLines([]);
    setConversationId(null);
  };

  return (
    <Card>
      <CardHeader
        title="Try it"
        description="Ask the bot what your visitors would ask. It answers from what it knows, like on your website; each answer counts in this month's messages."
        actions={
          <Button size="sm" variant="secondary" onClick={restart} disabled={busy || lines.length === 0}>
            New conversation
          </Button>
        }
      />
      <div ref={logRef} className="mt-4 h-96 space-y-2 overflow-y-auto rounded-md border border-gray-200 bg-gray-50 p-4">
        {lines.length === 0 && <p className="text-sm text-gray-500">E.g. “What does a new screen cost?” or “When are you open?”</p>}
        {lines.map((line, index) => (
          <div
            key={index}
            className={
              line.kind === 'visitor'
                ? 'ml-auto max-w-[80%] whitespace-pre-wrap rounded-lg bg-indigo-600 px-3 py-2 text-sm text-white'
                : line.kind === 'bot'
                  ? 'max-w-[80%] rounded-lg bg-white px-3 py-2 text-sm text-gray-900 shadow-sm'
                  : line.kind === 'note'
                    ? 'text-center text-xs text-gray-500'
                    : 'text-center text-xs text-red-600'
            }
          >
            {line.kind === 'bot' ? <BotReply text={line.text} /> : line.text}
          </div>
        ))}
        {busy && <p className="text-sm italic text-gray-500">Writing…</p>}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          value={message}
          maxLength={CHAT_MESSAGE_MAX_LENGTH}
          placeholder="Write a message…"
          aria-label="Message"
          onChange={(e) => setMessage(e.target.value)}
        />
        <Button type="submit" disabled={busy || !message.trim()}>
          Send
        </Button>
      </form>
    </Card>
  );
}
