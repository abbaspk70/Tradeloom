'use client';

import { useState } from 'react';
import { Button, Modal } from '@/components/ui';
import { EntityPicker } from '@/components/entities/EntityPicker';
import { toCustomFieldKey } from '@/components/custom-fields/custom-field-labels';
import { EntityChips } from './EntityChips';
import { emptyAnswer, emptyQuestion, formToPayload, questionToForm } from './question-form';
import type { AnswerForm, QuestionForm } from './question-form';
import type { TradeInQuestion, UpdateTradeInQuestionData } from '@/types';

const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 text-sm';

interface QuestionFormModalProps {
  /** The question to edit, or null for a new one. Mount with a key per question. */
  question: TradeInQuestion | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (key: string, payload: UpdateTradeInQuestionData) => void;
  onError: (message: string) => void;
}

/** "Where": everywhere, or only for the chosen entities and those under them. */
function WhereInput({
  appliesToAll,
  entities,
  onChange,
  name,
}: {
  appliesToAll: boolean;
  entities: AnswerForm['entities'];
  onChange: (value: { appliesToAll: boolean; entities: AnswerForm['entities'] }) => void;
  name: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-1.5">
          <input type="radio" name={name} checked={appliesToAll} onChange={() => onChange({ appliesToAll: true, entities })} />
          All entities
        </label>
        <label className="flex items-center gap-1.5">
          <input type="radio" name={name} checked={!appliesToAll} onChange={() => onChange({ appliesToAll: false, entities })} />
          Only these (and everything under them)
        </label>
      </div>
      {!appliesToAll && <EntityChips entities={entities} onChange={(list) => onChange({ appliesToAll, entities: list })} />}
    </div>
  );
}

function AnswerEditor({
  answer,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  answer: AnswerForm;
  index: number;
  count: number;
  onChange: (answer: AnswerForm) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-lg border border-gray-200 p-3 space-y-3">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <label htmlFor="question-form-modal-answer" className="block text-xs font-medium text-gray-600 mb-1">Answer *</label>
          <input id="question-form-modal-answer"
            type="text"
            value={answer.label}
            onChange={(e) => onChange({ ...answer, label: e.target.value })}
            placeholder="e.g., Cracked"
            className={inputClass}
            required
          />
        </div>
        <div className="w-32">
          <label htmlFor="question-form-modal-deduction" className="block text-xs font-medium text-gray-600 mb-1">Deduction %</label>
          <input id="question-form-modal-deduction"
            type="text"
            inputMode="decimal"
            value={answer.percent}
            onChange={(e) => onChange({ ...answer, percent: e.target.value })}
            className={inputClass}
            required
          />
        </div>
        <div className="flex gap-1 pt-6">
          <button type="button" disabled={index === 0} onClick={() => onMove(index - 1)} className="px-1.5 text-gray-500 disabled:opacity-30" aria-label="Move up">▲</button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(index + 1)} className="px-1.5 text-gray-500 disabled:opacity-30" aria-label="Move down">▼</button>
          <button type="button" disabled={count === 1} onClick={onRemove} className="px-1.5 text-red-500 disabled:opacity-30" aria-label="Remove answer">✕</button>
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-gray-600 mb-1">Offered for</p>
        <WhereInput
          name={`answer-where-${index}`}
          appliesToAll={answer.appliesToAll}
          entities={answer.entities}
          onChange={(where) => onChange({ ...answer, ...where })}
        />
      </div>

      <div>
        <p className="text-xs font-medium text-gray-600 mb-1">
          Other percentages <span className="font-normal text-gray-500">(the nearest entity wins: device, then series, then brand)</span>
        </p>
        <div className="space-y-2">
          {answer.deductions.map((deduction, i) => (
            <div key={deduction.entity.id} className="flex items-center gap-2 text-sm">
              <span className="flex-1 truncate">{deduction.entity.name}</span>
              <input
                type="text"
                inputMode="decimal"
                value={deduction.percent}
                onChange={(e) =>
                  onChange({
                    ...answer,
                    deductions: answer.deductions.map((d, j) => (j === i ? { ...d, percent: e.target.value } : d)),
                  })
                }
                className="w-24 px-2 py-1 border border-gray-300 rounded"
                aria-label={`Percentage for ${deduction.entity.name}`}
              />
              <span className="text-gray-500">%</span>
              <button
                type="button"
                onClick={() => onChange({ ...answer, deductions: answer.deductions.filter((_, j) => j !== i) })}
                className="text-red-500 text-xs"
              >
                Remove
              </button>
            </div>
          ))}
          <EntityPicker
            value=""
            placeholder="Set a percentage for a brand, series or device..."
            onChange={(entity) => {
              if (entity && !answer.deductions.some((d) => d.entity.id === entity.id)) {
                onChange({
                  ...answer,
                  deductions: [
                    ...answer.deductions,
                    { entity: { id: entity.id, name: entity.name, slug: entity.slug }, percent: answer.percent },
                  ],
                });
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function QuestionFormModal({ question, isSaving, onClose, onSave, onError }: QuestionFormModalProps) {
  const [form, setForm] = useState<QuestionForm>(() => (question ? questionToForm(question) : emptyQuestion()));
  // The key follows the label until it is edited by hand
  const [keyEdited, setKeyEdited] = useState(false);

  const setAnswer = (index: number, answer: AnswerForm) =>
    setForm({ ...form, answers: form.answers.map((a, i) => (i === index ? answer : a)) });

  const moveAnswer = (from: number, to: number) => {
    const answers = [...form.answers];
    const [moved] = answers.splice(from, 1);
    answers.splice(to, 0, moved);
    setForm({ ...form, answers });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onSave(form.key, formToPayload(form));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Check the percentages');
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={question ? 'Edit question' : 'New question'} size="3xl">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="question-form-modal-question" className="block text-sm font-medium text-gray-700 mb-1">Question *</label>
            <input id="question-form-modal-question"
              type="text"
              value={form.label}
              onChange={(e) =>
                setForm({
                  ...form,
                  label: e.target.value,
                  ...(!question && !keyEdited && { key: toCustomFieldKey(e.target.value) }),
                })
              }
              placeholder="e.g., Screen condition"
              className={inputClass}
              required
            />
          </div>
          <div>
            <label htmlFor="question-form-modal-key" className="block text-sm font-medium text-gray-700 mb-1">Key *</label>
            <input id="question-form-modal-key"
              type="text"
              value={form.key}
              onChange={(e) => {
                setKeyEdited(true);
                setForm({ ...form, key: e.target.value });
              }}
              className={`${inputClass} font-mono disabled:bg-gray-100`}
              disabled={!!question}
              required
            />
            <p className="text-xs text-gray-500 mt-1">Used by the store&apos;s picker; fixed once created</p>
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.multiple} onChange={(e) => setForm({ ...form, multiple: e.target.checked })} />
          The customer may pick several answers (e.g. faults); each one picked is deducted
        </label>

        <div>
          <p className="text-sm font-medium text-gray-700 mb-1">Asked for</p>
          <WhereInput
            name="question-where"
            appliesToAll={form.appliesToAll}
            entities={form.entities}
            onChange={(where) => setForm({ ...form, ...where })}
          />
        </div>

        <div className="space-y-3">
          <p className="text-sm font-medium text-gray-700">
            Answers <span className="font-normal text-gray-500">(100 % gives an offer of 0 kr)</span>
          </p>
          {form.answers.map((answer, index) => (
            <AnswerEditor
              key={answer.id ?? `new-${index}`}
              answer={answer}
              index={index}
              count={form.answers.length}
              onChange={(a) => setAnswer(index, a)}
              onMove={(to) => moveAnswer(index, to)}
              onRemove={() => setForm({ ...form, answers: form.answers.filter((_, i) => i !== index) })}
            />
          ))}
          <Button type="button" variant="secondary" size="sm" onClick={() => setForm({ ...form, answers: [...form.answers, emptyAnswer()] })}>
            + Add answer
          </Button>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={isSaving || !form.label.trim() || !form.key}>
            {isSaving ? 'Saving...' : question ? 'Save' : 'Create'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
