'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CHAT_ANSWER_MAX_LENGTH, CHAT_QUESTION_MAX_LENGTH, MAX_CHAT_QUESTIONS } from '@tradeloom/contracts';
import { MessageCircleQuestion, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import type { ChatQuestion } from '@/types';
import { LoadFailed } from '@/components/ui/load-failed';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { questionFormSchema, type QuestionForm } from './chat-question-form';
import { starterQuestions } from './chat-question-starters';
import { useChatQuestions, useChatSettings, useDeleteChatQuestion, useSaveChatQuestion } from './use-chat';

/** The question being written: a new one (id null, maybe a suggestion's text) or one to change */
type Editing = { id: string | null; form: QuestionForm };

/**
 * The shop's own questions and answers (docs/design/chatbot.md § 10): what the bot should
 * know beyond prices, hours and contacts, such as drop-in, payment or services without a
 * fixed price. Each one reaches the bot as soon as it is saved.
 */
export function ChatQuestionsCard() {
  const t = useTranslations('chat.questions');
  const questions = useChatQuestions();
  const remove = useDeleteChatQuestion();
  // The chat's language, for the suggested questions (shown once it is known)
  const language = useChatSettings().data?.language;
  const [editing, setEditing] = useState<Editing | null>(null);

  const list = questions.data;
  const room = !!list && list.length < MAX_CHAT_QUESTIONS;
  const add = (question = '') => setEditing({ id: null, form: { question, answer: '' } });

  return (
    <Card id="chat-questions" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        {room && list.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => add()}>
            <Plus aria-hidden="true" />
            {t('add')}
          </Button>
        )}
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>

      {questions.isError && !list ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void questions.refetch()} />
      ) : !list ? (
        <Skeleton className="h-24" aria-hidden="true" />
      ) : list.length === 0 ? (
        <EmptyState icon={MessageCircleQuestion} title={t('none')} action={<Button onClick={() => add()}>{t('add')}</Button>} />
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.map((item) => (
            <QuestionRow
              key={item.id}
              item={item}
              onEdit={() => setEditing({ id: item.id, form: { question: item.question, answer: item.answer } })}
              onRemove={() => remove.mutateAsync(item.id)}
            />
          ))}
        </ul>
      )}

      {room && language && <Suggestions questions={starterQuestions(language, list.map((item) => item.question))} onPick={add} />}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-xl">{editing && <QuestionDialog editing={editing} onDone={() => setEditing(null)} />}</DialogContent>
      </Dialog>
    </Card>
  );
}

function QuestionRow({ item, onEdit, onRemove }: { item: ChatQuestion; onEdit: () => void; onRemove: () => Promise<unknown> }) {
  const t = useTranslations('chat.questions');
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-medium">{item.question}</p>
        <p className="mt-1 text-sm whitespace-pre-wrap text-muted-foreground">{item.answer}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="outline" onClick={onEdit} aria-label={t('editNamed', { question: item.question })}>
          {t('edit')}
        </Button>
        <ConfirmRemove
          label={t('remove')}
          ariaLabel={t('removeNamed', { question: item.question })}
          title={t('removeTitle')}
          description={t('confirmRemove', { question: item.question })}
          onConfirm={onRemove}
          done={t('removed')}
          failed={t('removeFailed')}
        />
      </div>
    </li>
  );
}

function QuestionDialog({ editing, onDone }: { editing: Editing; onDone: () => void }) {
  const t = useTranslations('chat.questions');
  const tc = useTranslations('common');
  const form = useForm<QuestionForm>({ resolver: zodResolver(questionFormSchema), defaultValues: editing.form });
  const save = useSaveChatQuestion();
  const [error, setError] = useState('');

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      await save.mutateAsync({ id: editing.id, data: values });
      toast.success(t('saved'));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing.id ? t('editTitle') : t('addTitle')}</DialogTitle>
        <DialogDescription>{t('dialogDescription')}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <FormField
            control={form.control}
            name="question"
            render={({ field }) => (
              <FormItem label={t('question')}>
                <Input maxLength={CHAT_QUESTION_MAX_LENGTH} placeholder={t('questionPlaceholder')} {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="answer"
            render={({ field }) => (
              <FormItem label={t('answer')}>
                <Textarea rows={5} maxLength={CHAT_ANSWER_MAX_LENGTH} placeholder={t('answerPlaceholder')} {...field} />
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onDone}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}

/** Questions visitors often ask that the shop has not answered yet: one click opens Add with it */
function Suggestions({ questions, onPick }: { questions: string[]; onPick: (question: string) => void }) {
  const t = useTranslations('chat.questions');
  if (questions.length === 0) return null;
  return (
    <section aria-labelledby="chat-question-suggestions" className="flex flex-col gap-2 border-t border-border pt-4">
      <h3 id="chat-question-suggestions" className="text-sm font-medium">
        {t('suggestionsTitle')}
      </h3>
      <p className="text-xs text-muted-foreground">{t('suggestionsHint')}</p>
      <div className="flex flex-wrap gap-2">
        {questions.map((question) => (
          <Button key={question} size="sm" variant="outline" className="h-auto min-h-8 rounded-full py-1 whitespace-normal" onClick={() => onPick(question)}>
            <Plus aria-hidden="true" />
            {question}
          </Button>
        ))}
      </div>
    </section>
  );
}
