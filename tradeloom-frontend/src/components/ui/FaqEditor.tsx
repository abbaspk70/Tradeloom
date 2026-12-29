'use client';

import { useTranslations } from 'use-intl';
import { FAQ_MAX } from '@tradeloom/contracts';
import type { FaqItem } from '@tradeloom/contracts';

interface FaqEditorProps {
  items: FaqItem[];
  onChange: (items: FaqItem[]) => void;
  // What the list is for, under the heading
  hint: string;
  questionPlaceholder: string;
}

// Swaps two neighbours (for the up and down buttons)
const swap = (items: FaqItem[], a: number, b: number) =>
  items.map((item, i) => (i === a ? items[b] : i === b ? items[a] : item));

/** Questions and answers: add, edit, reorder, remove (service types, trade-in pages). */
export function FaqEditor({ items, onChange, hint, questionPlaceholder }: FaqEditorProps) {
  const t = useTranslations('ui.faq');
  const set = (idx: number, change: Partial<FaqItem>) =>
    onChange(items.map((item, i) => (i === idx ? { ...item, ...change } : item)));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-800">{t('title')}</h3>
        <button type="button" disabled={items.length >= FAQ_MAX} onClick={() => onChange([...items, { question: '', answer: '' }])} className="text-sm text-indigo-600 hover:text-indigo-800 disabled:text-gray-400">{t('add')}</button>
      </div>
      <p className="text-xs text-gray-500">{hint}</p>
      {items.map((item, idx) => (
        <div key={idx} className="border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50">
          <div className="flex gap-2">
            <input type="text" maxLength={500} value={item.question} onChange={(e) => set(idx, { question: e.target.value })} className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder={questionPlaceholder} aria-label={t('question', { number: idx + 1 })} />
            <button type="button" title={t('moveUp')} aria-label={t('moveUp')} disabled={idx === 0} onClick={() => onChange(swap(items, idx, idx - 1))} className="px-2 text-gray-500 disabled:text-gray-300">↑</button>
            <button type="button" title={t('moveDown')} aria-label={t('moveDown')} disabled={idx === items.length - 1} onClick={() => onChange(swap(items, idx, idx + 1))} className="px-2 text-gray-500 disabled:text-gray-300">↓</button>
            <button type="button" title={t('remove')} aria-label={t('remove')} onClick={() => onChange(items.filter((_, i) => i !== idx))} className="px-2 text-red-500 hover:text-red-700">×</button>
          </div>
          <textarea maxLength={5000} value={item.answer} onChange={(e) => set(idx, { answer: e.target.value })} rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder={t('answerPlaceholder')} aria-label={t('answer', { number: idx + 1 })} />
        </div>
      ))}
    </div>
  );
}
