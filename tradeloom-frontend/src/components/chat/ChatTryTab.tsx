'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { CHAT_MESSAGE_MAX_LENGTH } from '@tradeloom/contracts';
import { chatApi } from '@/lib/api';
import { Button, Card, CardHeader } from '@/components/legacy';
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
  const t = useTranslations('chat.try');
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
        if (reply.limit === 'conversation') added.push({ kind: 'note', text: t('conversationLimit') });
        if (reply.limit === 'allowance') added.push({ kind: 'note', text: t('allowanceUsed') });
        if (reply.handOff) added.push({ kind: 'note', text: t('formShown') });
        setLines((current) => [...current, ...added]);
      })
      .catch((err: unknown) => {
        setLines((current) => [
          ...current,
          { kind: 'error', text: err instanceof Error ? err.message : t('failed') },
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
        title={t('title')}
        description={t('description')}
        actions={
          <Button size="sm" variant="secondary" onClick={restart} disabled={busy || lines.length === 0}>
            {t('newConversation')}
          </Button>
        }
      />
      <div ref={logRef} className="mt-4 h-96 space-y-2 overflow-y-auto rounded-md border border-gray-200 bg-gray-50 p-4">
        {lines.length === 0 && <p className="text-sm text-gray-500">{t('example')}</p>}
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
        {busy && <p className="text-sm italic text-gray-500">{t('writing')}</p>}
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
          placeholder={t('placeholder')}
          aria-label={t('message')}
          onChange={(e) => setMessage(e.target.value)}
        />
        <Button type="submit" disabled={busy || !message.trim()}>
          {t('send')}
        </Button>
      </form>
    </Card>
  );
}
