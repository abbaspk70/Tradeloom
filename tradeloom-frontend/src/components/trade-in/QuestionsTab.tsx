'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { tradeInApi } from '@/lib/api';
import { Button, Card } from '@/components/legacy';
import { QuestionFormModal } from './QuestionFormModal';
import { whereLabel } from './question-form';
import type { TradeInQuestion, UpdateTradeInQuestionData } from '@/types';

interface QuestionsTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** The rounding step, saved on its own. */
function RoundingSetting({ getToken, onError }: QuestionsTabProps) {
  const t = useTranslations('tradeIn.questions');
  const tc = useTranslations('common');
  const [step, setStep] = useState('');
  const [saved, setSaved] = useState<number | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    tradeInApi
      .getSettings(token)
      .then((settings) => {
        if (cancelled) return;
        setSaved(settings.roundingStep);
        setStep(String(settings.roundingStep));
      })
      .catch((err: unknown) => onError(message(err, t('settingsLoadFailed'))));
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, t]);

  const save = () => {
    const token = getToken();
    const value = Number(step);
    if (!token) return;
    if (!Number.isInteger(value) || value < 1) {
      onError(t('roundingInvalid'));
      return;
    }
    tradeInApi
      .saveSettings(token, value)
      .then((settings) => setSaved(settings.roundingStep))
      .catch((err: unknown) => onError(message(err, t('roundingSaveFailed'))));
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
      <span>{t('roundedTo')}</span>
      <input
        type="number"
        min={1}
        value={step}
        onChange={(e) => setStep(e.target.value)}
        className="w-20 px-2 py-1 border border-gray-300 rounded"
        aria-label={t('roundingStep')}
      />
      <span>kr</span>
      {saved !== null && String(saved) !== step && (
        <Button size="sm" onClick={save}>{tc('save')}</Button>
      )}
    </div>
  );
}

/** The questions the customer answers, in the order the store asks them. */
export function QuestionsTab({ getToken, onError }: QuestionsTabProps) {
  const t = useTranslations('tradeIn.questions');
  const tc = useTranslations('common');
  const where = { all: t('allEntities'), none: t('noEntity') };
  const [questions, setQuestions] = useState<TradeInQuestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  // undefined: closed; null: a new question
  const [editing, setEditing] = useState<TradeInQuestion | null | undefined>(undefined);

  const fetchQuestions = useCallback(
    (token: string) =>
      tradeInApi
        .getQuestions(token)
        .then(setQuestions)
        .catch((err: unknown) => onError(message(err, t('loadFailed'))))
        .finally(() => setIsLoading(false)),
    [onError, t],
  );

  useEffect(() => {
    const token = getToken();
    if (token) fetchQuestions(token);
  }, [getToken, fetchQuestions]);

  const save = async (key: string, payload: UpdateTradeInQuestionData) => {
    const token = getToken();
    if (!token || editing === undefined) return;
    try {
      setIsSaving(true);
      if (editing) {
        const updated = await tradeInApi.updateQuestion(token, editing.id, payload);
        setQuestions(questions.map((q) => (q.id === updated.id ? updated : q)));
      } else {
        const created = await tradeInApi.createQuestion(token, { ...payload, key });
        setQuestions([...questions, created]);
      }
      setEditing(undefined);
    } catch (err) {
      onError(message(err, t('saveFailed')));
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (question: TradeInQuestion) => {
    const token = getToken();
    if (!token || !confirm(t('confirmDelete', { name: question.label, count: question.answers.length }))) return;
    try {
      await tradeInApi.deleteQuestion(token, question.id);
      setQuestions(questions.filter((q) => q.id !== question.id));
    } catch (err) {
      onError(message(err, t('deleteFailed')));
    }
  };

  const move = async (from: number, to: number) => {
    const token = getToken();
    if (!token) return;
    const ids = questions.map((q) => q.id);
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    try {
      setQuestions(await tradeInApi.reorderQuestions(token, ids));
    } catch (err) {
      onError(message(err, t('reorderFailed')));
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <RoundingSetting getToken={getToken} onError={onError} />
          <Button onClick={() => setEditing(null)}>{t('add')}</Button>
        </div>
      </Card>

      {editing !== undefined && (
        <QuestionFormModal
          key={editing?.id ?? 'new'}
          question={editing}
          isSaving={isSaving}
          onClose={() => setEditing(undefined)}
          onSave={save}
          onError={onError}
        />
      )}

      <Card padding="none">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">{tc('loading')}</div>
        ) : questions.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            {t('none')}
          </div>
        ) : (
          <div className="divide-y divide-gray-200">
            {questions.map((question, index) => (
              <div key={question.id} className="p-4 flex items-start justify-between gap-4">
                <div className="flex gap-3">
                  <div className="flex flex-col text-gray-500">
                    <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)} className="disabled:opacity-30" aria-label={t('moveUp', { name: question.label })}>▲</button>
                    <button type="button" disabled={index === questions.length - 1} onClick={() => move(index, index + 1)} className="disabled:opacity-30" aria-label={t('moveDown', { name: question.label })}>▼</button>
                  </div>
                  <div>
                    <h3 className="font-medium text-gray-900">{question.label}</h3>
                    <p className="text-sm text-gray-500">
                      <span className="font-mono">{question.key}</span> • {question.multiple ? t('several') : t('one')} •{' '}
                      {whereLabel(question.appliesToAll, question.entities, where)}
                    </p>
                    <ul className="mt-2 space-y-0.5 text-sm text-gray-700">
                      {question.answers.map((answer) => (
                        <li key={answer.id}>
                          {answer.label} <span className="text-gray-500">−{answer.deductionPercent} %</span>
                          {!answer.appliesToAll && (
                            <span className="text-gray-500"> · {whereLabel(false, answer.entities, where)}</span>
                          )}
                          {answer.deductions.length > 0 && (
                            <span className="text-gray-500">
                              {' '}· {answer.deductions.map((d) => `${d.entity.name} −${d.deductionPercent} %`).join(', ')}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="flex shrink-0 gap-3 text-sm">
                  <button type="button" onClick={() => setEditing(question)} className="text-indigo-600 hover:text-indigo-800">{t('edit')}</button>
                  <button type="button" onClick={() => remove(question)} className="text-red-600 hover:text-red-800">{t('delete')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
