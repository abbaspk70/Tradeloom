import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { cn } from '@/lib/cn';
import type { ChatConversationMessage } from '@/types';
import { BotReply } from './BotReply';

/** A time in a conversation; `locale` is the reader's (useLocaleTag) on a moved screen */
export const formatChatTime = (iso: string, locale = 'sv-SE') => new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });

/** A conversation as the shop reads it: the visitor on the right, the bot on the left, its replies formatted as the widget shows them, with the visitor's thumbs. Never HTML. */
export function ConversationMessages({ messages, empty }: { messages: ChatConversationMessage[]; empty: string }) {
  const t = useTranslations('chat');
  const locale = useLocaleTag();
  if (messages.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto rounded-lg border border-border bg-muted p-3 font-sans">
      {messages.map((message) => {
        const visitor = message.role === 'user';
        return (
          <li key={message.id} className={cn('flex', visitor ? 'justify-end' : 'justify-start')}>
            <div
              className={cn(
                'max-w-[85%] rounded-lg px-3 py-2 text-sm',
                visitor ? 'bg-primary text-primary-foreground' : message.notAnswered ? 'border border-attention-foreground/40 bg-attention text-attention-foreground' : 'border border-border bg-card text-card-foreground',
              )}
            >
              {visitor ? <div className="whitespace-pre-wrap">{message.text}</div> : <BotReply text={message.text} />}
              <div className={cn('mt-1 text-xs', visitor ? 'text-primary-foreground/85' : 'text-muted-foreground')}>
                {visitor ? t('visitor') : t('bot')} · {formatChatTime(message.createdAt, locale)}
                {message.notAnswered && <span className="font-medium text-attention-foreground"> · {t('notAnswered')}</span>}
                {message.feedback === 'up' && <span className="text-success"> · {t('helpful')}</span>}
                {message.feedback === 'down' && <span className="font-medium text-destructive"> · {t('notHelpful')}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
