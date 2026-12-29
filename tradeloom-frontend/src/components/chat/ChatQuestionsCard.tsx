'use client';

import { useEffect, useState } from 'react';
import { CHAT_ANSWER_MAX_LENGTH, CHAT_QUESTION_MAX_LENGTH, MAX_CHAT_QUESTIONS, type ChatLanguage } from '@tradeloom/contracts';
import { chatApi } from '@/lib/api';
import type { ChatQuestion } from '@/types';
import { Button, Card, CardHeader, Modal } from '@/components/ui';
import { starterQuestions } from './chat-question-starters';

interface Editing {
  id: string | null;
  question: string;
  answer: string;
}

const inputClass =
  'mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500';

/**
 * The shop's own questions and answers (docs/design/chatbot.md § 10): what the bot should
 * know beyond prices, hours and contacts, such as drop-in, payment or services without a
 * fixed price. Each one reaches the bot as soon as it is saved.
 */
export function ChatQuestionsCard({
  getToken,
  onError,
  onChanged,
}: {
  getToken: () => string | null;
  onError: (message: string) => void;
  onChanged: () => void;
}) {
  const [questions, setQuestions] = useState<ChatQuestion[] | null>(null);
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  // The chat's language, for the suggested questions (shown once it is known)
  const [language, setLanguage] = useState<ChatLanguage | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getSettings(token)
      .then((settings) => {
        if (!cancelled) setLanguage(settings.language);
      })
      .catch(() => {
        // Only the suggestions need it; the list works without them
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getQuestions(token)
      .then((list) => {
        if (!cancelled) setQuestions(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : 'The questions could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, reload]);

  const run = (action: (token: string) => Promise<unknown>, failure: string, after?: () => void) => {
    const token = getToken();
    if (!token) return;
    setBusy(true);
    action(token)
      .then(() => {
        after?.();
        setReload((n) => n + 1);
        onChanged();
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : failure))
      .finally(() => setBusy(false));
  };

  const save = () => {
    if (!editing) return;
    const data = { question: editing.question.trim(), answer: editing.answer.trim() };
    run(
      (token) => (editing.id ? chatApi.updateQuestion(token, editing.id, data) : chatApi.createQuestion(token, data)),
      'The question could not be saved',
      () => setEditing(null),
    );
  };

  return (
    <Card>
      <CardHeader
        title="Your questions and answers"
        description="What the bot should know beyond your prices, opening hours and contacts: e.g. whether customers need to book, how they can pay, or services without a fixed price. Write the answer as you would say it to a customer."
        actions={
          questions && questions.length < MAX_CHAT_QUESTIONS ? (
            <Button size="sm" onClick={() => setEditing({ id: null, question: '', answer: '' })}>
              Add
            </Button>
          ) : undefined
        }
      />
      {!questions ? (
        <p className="mt-4 text-sm text-gray-500">Loading…</p>
      ) : questions.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">None yet. Without them the bot says it does not know and offers the contact form.</p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-100">
          {questions.map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{item.question}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{item.answer}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setEditing({ id: item.id, question: item.question, answer: item.answer })}
                >
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(`Remove “${item.question}”? The bot stops using it at once.`)) {
                      run((token) => chatApi.deleteQuestion(token, item.id), 'The question could not be removed');
                    }
                  }}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {questions && language && questions.length < MAX_CHAT_QUESTIONS && (
        <Suggestions
          questions={starterQuestions(
            language,
            questions.map((item) => item.question),
          )}
          onPick={(question) => setEditing({ id: null, question, answer: '' })}
        />
      )}

      <Modal isOpen={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'Edit question' : 'Add a question'} size="lg">
        {editing && (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Question</span>
              <input
                className={inputClass}
                value={editing.question}
                maxLength={CHAT_QUESTION_MAX_LENGTH}
                placeholder="Behöver jag boka tid?"
                onChange={(e) => setEditing({ ...editing, question: e.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-gray-700">Answer</span>
              <textarea
                className={inputClass}
                rows={4}
                value={editing.answer}
                maxLength={CHAT_ANSWER_MAX_LENGTH}
                placeholder="Nej, du kan komma in utan att boka under våra öppettider."
                onChange={(e) => setEditing({ ...editing, answer: e.target.value })}
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !editing.question.trim() || !editing.answer.trim()}>
                Save
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}

/** Questions visitors often ask that the shop has not answered yet: one click opens Add with it */
function Suggestions({ questions, onPick }: { questions: string[]; onPick: (question: string) => void }) {
  if (questions.length === 0) return null;
  return (
    <div className="mt-4 border-t border-gray-100 pt-4">
      <p className="text-sm font-medium text-gray-700">Questions visitors often ask</p>
      <p className="mt-0.5 text-xs text-gray-500">Pick one to write your answer; leave out what does not fit your shop.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {questions.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => onPick(question)}
            className="rounded-full border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:border-indigo-400 hover:text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            + {question}
          </button>
        ))}
      </div>
    </div>
  );
}
