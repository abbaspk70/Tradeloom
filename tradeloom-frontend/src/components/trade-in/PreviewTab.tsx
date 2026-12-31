'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { tradeInOffer } from '@tradeloom/contracts';
import { tradeInApi } from '@/lib/api';
import { Card } from '@/components/legacy';
import { EntityPicker } from '@/components/entities/EntityPicker';
import type { TradeInDevice } from '@/types';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { formatKr } from './trade-in-request';

interface PreviewTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}


/** A device as the store's picker will show it, and the offer for the answers chosen. */
export function PreviewTab({ getToken, onError }: PreviewTabProps) {
  const t = useTranslations('tradeIn.preview');
  const localeTag = useLocaleTag();
  const kr = (amount: number) => formatKr(amount, localeTag);
  const [entityId, setEntityId] = useState('');
  const [device, setDevice] = useState<TradeInDevice | null>(null);
  const [priceIndex, setPriceIndex] = useState(0);
  // Chosen answer keys per question key
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  // The value picked per asked attribute key (colour)
  const [picked, setPicked] = useState<Record<string, string>>({});

  const choose = async (id: string) => {
    setEntityId(id);
    setDevice(null);
    setChosen({});
    setPicked({});
    setPriceIndex(0);
    const token = getToken();
    if (!id || !token) return;
    try {
      setDevice(await tradeInApi.device(token, id));
    } catch (err) {
      onError(err instanceof Error ? err.message : t('loadFailed'));
    }
  };

  const toggle = (questionKey: string, answerKey: string, multiple: boolean) => {
    const current = chosen[questionKey] ?? [];
    const next = multiple
      ? current.includes(answerKey)
        ? current.filter((k) => k !== answerKey)
        : [...current, answerKey]
      : [answerKey];
    setChosen({ ...chosen, [questionKey]: next });
  };

  const base = device?.prices[priceIndex];
  const percents = (device?.questions ?? []).flatMap((question) =>
    question.answers.filter((answer) => (chosen[question.key] ?? []).includes(answer.key)).map((answer) => answer.percent),
  );
  const unanswered = [
    ...(device?.attributes ?? []).filter((a) => !picked[a.key]).map((a) => a.label),
    ...(device?.questions ?? []).filter((q) => !q.multiple && !(chosen[q.key] ?? []).length).map((q) => q.label),
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <Card className="lg:col-span-2">
        <div className="space-y-5">
          <div className="max-w-md">
            <label htmlFor="preview-device" className="block text-sm font-medium text-gray-700 mb-1">{t('device')}</label>
            <EntityPicker id="preview-device" value={entityId} onChange={(entity) => choose(entity?.id ?? '')} placeholder={t('chooseDevice')} />
          </div>

          {device && device.prices.length === 0 && (
            <p className="text-sm text-amber-700">{t('noBasePrice')}</p>
          )}

          {device?.attributes.map((attribute) => (
            <div key={attribute.key}>
              <p className="text-sm font-medium text-gray-700 mb-1">
                {attribute.label} <span className="font-normal text-gray-500">{t('noEffect')}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {attribute.values.map((value) => {
                  const isChosen = picked[attribute.key] === value.value;
                  return (
                    <label key={value.value} className={`px-3 py-1.5 rounded-lg border text-sm cursor-pointer ${isChosen ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300'}`}>
                      <input
                        type="radio"
                        className="sr-only"
                        checked={isChosen}
                        onChange={() => setPicked({ ...picked, [attribute.key]: value.value })}
                      />
                      {value.label}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          {device && device.prices.length > 1 && (
            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">{device.storageLabel ?? t('storage')}</p>
              <div className="flex flex-wrap gap-2">
                {device.prices.map((price, index) => (
                  <label key={price.attributeValueId ?? 'one'} className={`px-3 py-1.5 rounded-lg border text-sm cursor-pointer ${index === priceIndex ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300'}`}>
                    <input type="radio" className="sr-only" checked={index === priceIndex} onChange={() => setPriceIndex(index)} />
                    {price.storage}
                  </label>
                ))}
              </div>
            </div>
          )}

          {device?.questions.map((question) => (
            <div key={question.key}>
              <p className="text-sm font-medium text-gray-700 mb-1">
                {question.label} {question.multiple && <span className="font-normal text-gray-500">{t('pickAll')}</span>}
              </p>
              <div className="flex flex-wrap gap-2">
                {question.answers.map((answer) => {
                  const isChosen = (chosen[question.key] ?? []).includes(answer.key);
                  return (
                    <label key={answer.key} className={`px-3 py-1.5 rounded-lg border text-sm cursor-pointer ${isChosen ? 'border-indigo-500 bg-indigo-50' : 'border-gray-300'}`}>
                      <input
                        type={question.multiple ? 'checkbox' : 'radio'}
                        className="sr-only"
                        checked={isChosen}
                        onChange={() => toggle(question.key, answer.key, question.multiple)}
                      />
                      {answer.label} <span className="text-gray-500">−{answer.percent} %</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="h-fit">
        <p className="text-sm text-gray-500">{t('offer')}</p>
        {device && base ? (
          <>
            <p className="text-3xl font-semibold text-gray-900 mt-1">
              {kr(tradeInOffer(base.price, percents, device.roundingStep))}
            </p>
            <p className="text-xs text-gray-500 mt-2">
              {t('calculation', {
                base: kr(base.price),
                size: base.storage ? ` (${base.storage})` : '',
                percent: percents.reduce((sum, p) => sum + p, 0),
                step: device.roundingStep,
              })}
            </p>
            {unanswered.length > 0 && (
              <p className="text-xs text-amber-700 mt-2">{t('notAnswered', { questions: unanswered.join(', ') })}</p>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-500 mt-1">{t('chooseWithPrice')}</p>
        )}
      </Card>
    </div>
  );
}
