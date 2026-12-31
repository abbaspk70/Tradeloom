'use client';

import { CHAT_MESSAGE_MAX_LENGTH } from '@tradeloom/contracts';
import { RotateCcw, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/cn';
import { BotReply } from './BotReply';
import { useTryMessage } from './use-chat';

type TryMessage = ReturnType<typeof useTryMessage>;

interface Line {
  kind: 'visitor' | 'bot' | 'note' | 'error';
  text: string;
}

/**
 * Try it (docs/design/chatbot.md, screens): the shop asks its own bot inside Tradeloom, answered
 * exactly as on the website (switched on or not), so it can test before pasting the line. Every
 * answer counts in the month's usage. Where the website would show the contact form, a note
 * says so. The owner area's demos use it with their own `ask`.
 */
export function ChatTryTab({ ask: askOther }: { ask?: TryMessage } = {}) {
  const t = useTranslations('chat.try');
  const [lines, setLines] = useState<Line[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const own = useTryMessage();
  // Another shop's bot (the owner area's demos) asks through its own route
  const ask = askOther ?? own;
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines, ask.isPending]);

  const send = () => {
    const text = message.trim();
    if (!text || ask.isPending) return;
    setMessage('');
    setLines((current) => [...current, { kind: 'visitor', text }]);
    ask.mutate(
      { message: text, conversationId },
      {
        onSuccess: (reply) => {
          setConversationId(reply.conversationId);
          const added: Line[] = [];
          if (reply.reply) added.push({ kind: 'bot', text: reply.reply });
          if (reply.limit === 'conversation') added.push({ kind: 'note', text: t('conversationLimit') });
          if (reply.limit === 'allowance') added.push({ kind: 'note', text: t('allowanceUsed') });
          if (reply.handOff) added.push({ kind: 'note', text: t('formShown') });
          setLines((current) => [...current, ...added]);
        },
        onError: (error) => setLines((current) => [...current, { kind: 'error', text: error instanceof Error ? error.message : t('failed') }]),
      },
    );
  };

  const restart = () => {
    setLines([]);
    setConversationId(null);
  };

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <Button variant="outline" onClick={restart} disabled={ask.isPending || lines.length === 0}>
          <RotateCcw aria-hidden="true" />
          {t('newConversation')}
        </Button>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <div ref={logRef} role="log" aria-live="polite" aria-label={t('title')} className="h-96 overflow-y-auto rounded-lg border border-border bg-muted p-3">
        <ol className="flex flex-col gap-2">
          {lines.length === 0 && <li className="text-sm text-muted-foreground">{t('example')}</li>}
          {lines.map((line, index) => (
            <li
              key={index}
              className={cn(
                line.kind === 'visitor' && 'ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground',
                line.kind === 'bot' && 'max-w-[85%] rounded-lg border border-border bg-card px-3 py-2 text-sm text-card-foreground',
                line.kind === 'note' && 'text-center text-xs text-muted-foreground',
                line.kind === 'error' && 'text-center text-xs font-medium text-destructive',
              )}
            >
              {line.kind === 'bot' ? <BotReply text={line.text} /> : line.text}
            </li>
          ))}
          {ask.isPending && <li className="text-sm text-muted-foreground italic">{t('writing')}</li>}
        </ol>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <Input value={message} maxLength={CHAT_MESSAGE_MAX_LENGTH} placeholder={t('placeholder')} aria-label={t('message')} onChange={(event) => setMessage(event.target.value)} />
        <Button type="submit" disabled={ask.isPending || !message.trim()}>
          <SendHorizontal aria-hidden="true" />
          {t('send')}
        </Button>
      </form>
    </Card>
  );
}
