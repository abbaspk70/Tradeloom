import { useTranslations } from 'use-intl';
import type { ChatConversationMessage } from '@/types';
import { BotReply } from './BotReply';

export const formatChatTime = (iso: string) =>
  new Date(iso).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

/** A conversation as the shop reads it: the visitor on the right, the bot on the left, its replies formatted as the widget shows them, with the visitor's thumbs. Never HTML. */
export function ConversationMessages({ messages, empty }: { messages: ChatConversationMessage[]; empty: string }) {
  const t = useTranslations('chat');
  if (messages.length === 0) return <p className="text-sm text-gray-500">{empty}</p>;
  return (
    <ol className="space-y-2 max-h-[28rem] overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-3">
      {messages.map((m) => (
        <li key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
          <div
            className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
              m.role === 'user'
                ? 'bg-indigo-600 text-white'
                : m.notAnswered
                  ? 'bg-amber-50 border border-amber-300 text-gray-800'
                  : 'bg-white border border-gray-200 text-gray-800'
            }`}
          >
            {m.role === 'user' ? <div className="whitespace-pre-wrap">{m.text}</div> : <BotReply text={m.text} />}
            <div className={`mt-1 text-xs ${m.role === 'user' ? 'text-indigo-200' : 'text-gray-500'}`}>
              {m.role === 'user' ? t('visitor') : t('bot')} · {formatChatTime(m.createdAt)}
              {m.notAnswered && ` · ${t('notAnswered')}`}
              {m.feedback === 'up' && <span className="text-green-700"> · {t('helpful')}</span>}
              {m.feedback === 'down' && <span className="font-medium text-red-700"> · {t('notHelpful')}</span>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
