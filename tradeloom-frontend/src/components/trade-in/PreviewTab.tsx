'use client';

import { useState } from 'react';
import { tradeInOffer } from '@tradeloom/contracts';
import { tradeInApi } from '@/lib/api';
import { Card } from '@/components/ui';
import { EntityPicker } from '@/components/entities/EntityPicker';
import type { TradeInDevice } from '@/types';

interface PreviewTabProps {
  getToken: () => string | null;
  onError: (message: string) => void;
}

const formatKr = (amount: number) => `${amount.toLocaleString('sv-SE')} kr`;

/** A device as the store's picker will show it, and the offer for the answers chosen. */
export function PreviewTab({ getToken, onError }: PreviewTabProps) {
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
      onError(err instanceof Error ? err.message : 'Failed to load the device');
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
            <label htmlFor="preview-device" className="block text-sm font-medium text-gray-700 mb-1">Device</label>
            <EntityPicker id="preview-device" value={entityId} onChange={(entity) => choose(entity?.id ?? '')} placeholder="Choose a device..." />
          </div>

          {device && device.prices.length === 0 && (
            <p className="text-sm text-amber-700">This device has no base price, so the store makes it no offer.</p>
          )}

          {device?.attributes.map((attribute) => (
            <div key={attribute.key}>
              <p className="text-sm font-medium text-gray-700 mb-1">
                {attribute.label} <span className="font-normal text-gray-500">(no effect on the price)</span>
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
              <p className="text-sm font-medium text-gray-700 mb-1">{device.storageLabel ?? 'Storage'}</p>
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
                {question.label} {question.multiple && <span className="font-normal text-gray-500">(pick all that apply)</span>}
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
        <p className="text-sm text-gray-500">Offer</p>
        {device && base ? (
          <>
            <p className="text-3xl font-semibold text-gray-900 mt-1">
              {formatKr(tradeInOffer(base.price, percents, device.roundingStep))}
            </p>
            <p className="text-xs text-gray-500 mt-2">
              Base {formatKr(base.price)}
              {base.storage && ` (${base.storage})`} − {percents.reduce((sum, p) => sum + p, 0)} %, rounded down to {device.roundingStep} kr
            </p>
            {unanswered.length > 0 && (
              <p className="text-xs text-amber-700 mt-2">Not answered yet: {unanswered.join(', ')}</p>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-500 mt-1">Choose a device with a base price</p>
        )}
      </Card>
    </div>
  );
}
