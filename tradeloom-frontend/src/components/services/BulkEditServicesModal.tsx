'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button, Modal } from '@/components/legacy';
import type { BulkUpdateServicesData, PartAvailability } from '@/types';
import { toOptionalInt, usePartAvailability } from './part-availability';
import { fromDateTimeLocal } from './campaign';

type ServiceChanges = BulkUpdateServicesData['data'];

interface BulkEditServicesModalProps {
  /** How many services the change applies to, and how they were chosen. */
  count: number;
  scopeLabel: string;
  onClose: () => void;
  onApply: (changes: ServiceChanges) => Promise<void>;
}

const fieldClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm';

/**
 * The same repair-detail change for many services. Every field starts as "don't
 * change"; only the fields set are sent. Mount it when opening, so it starts empty.
 */
export function BulkEditServicesModal({ count, scopeLabel, onClose, onApply }: BulkEditServicesModalProps) {
  const t = useTranslations('services.bulkEdit');
  const tc = useTranslations('common');
  const availabilityOptions = usePartAvailability().options;
  const [availability, setAvailability] = useState<PartAvailability | ''>('');
  const [leadTimeDays, setLeadTimeDays] = useState('');
  const [durationMode, setDurationMode] = useState<'keep' | 'set' | 'clear'>('keep');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [durationMaxMinutes, setDurationMaxMinutes] = useState('');
  const [priceIsFrom, setPriceIsFrom] = useState<'' | 'yes' | 'no'>('');
  const [campaignMode, setCampaignMode] = useState<'keep' | 'price' | 'percentOff' | 'clear'>('keep');
  const [campaignValue, setCampaignValue] = useState('');
  const [campaignStartsAt, setCampaignStartsAt] = useState('');
  const [campaignEndsAt, setCampaignEndsAt] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changes: ServiceChanges = {
    ...(availability && { availability }),
    // The lead time belongs to "ordered on demand"; empty clears it
    ...(availability === 'order' && { leadTimeDays: toOptionalInt(leadTimeDays) }),
    // Both ends together: an empty upper end makes it a single time
    ...(durationMode === 'set' && toOptionalInt(durationMinutes) != null && {
      durationMinutes: toOptionalInt(durationMinutes),
      durationMaxMinutes: toOptionalInt(durationMaxMinutes),
    }),
    ...(durationMode === 'clear' && { durationMinutes: null, durationMaxMinutes: null }),
    ...(priceIsFrom && { priceIsFrom: priceIsFrom === 'yes' }),
    ...(campaignMode === 'clear' && { campaign: { mode: 'clear' as const } }),
    ...(campaignMode === 'price' && campaignValue !== '' && {
      campaign: {
        mode: 'price' as const,
        price: Number(campaignValue),
        startsAt: fromDateTimeLocal(campaignStartsAt),
        endsAt: fromDateTimeLocal(campaignEndsAt),
      },
    }),
    ...(campaignMode === 'percentOff' && toOptionalInt(campaignValue) != null && {
      campaign: {
        mode: 'percentOff' as const,
        percent: toOptionalInt(campaignValue) as number,
        startsAt: fromDateTimeLocal(campaignStartsAt),
        endsAt: fromDateTimeLocal(campaignEndsAt),
      },
    }),
  };
  const hasChanges = Object.keys(changes).length > 0;

  const apply = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onApply(changes);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={t('title', { count })} size="lg">
      <div className="space-y-5">
        <p className="text-sm text-gray-600">
          {t('appliesTo', { scope: scopeLabel })}
        </p>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="bulk-edit-services-modal-availability" className="block text-sm font-medium text-gray-700 mb-1">{t('availability')}</label>
            <select id="bulk-edit-services-modal-availability"
              value={availability}
              onChange={(e) => setAvailability(e.target.value as PartAvailability | '')}
              className={fieldClass}
            >
              <option value="">{t('keep')}</option>
              {availabilityOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          {availability === 'order' && (
            <div>
              <label htmlFor="bulk-edit-services-modal-lead-time-days" className="block text-sm font-medium text-gray-700 mb-1">{t('leadTime')}</label>
              <input id="bulk-edit-services-modal-lead-time-days"
                type="number"
                min={0}
                max={365}
                value={leadTimeDays}
                onChange={(e) => setLeadTimeDays(e.target.value)}
                className={fieldClass}
                placeholder={t('notShown')}
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="bulk-edit-services-modal-repair-time" className="block text-sm font-medium text-gray-700 mb-1">{t('time')}</label>
            <select id="bulk-edit-services-modal-repair-time"
              value={durationMode}
              onChange={(e) => setDurationMode(e.target.value as 'keep' | 'set' | 'clear')}
              className={fieldClass}
            >
              <option value="keep">{t('keep')}</option>
              <option value="set">{t('setTo')}</option>
              <option value="clear">{t('useType')}</option>
            </select>
          </div>
          {durationMode === 'set' && (
            <div>
              <span id="bulk-edit-repair-time" className="block text-sm font-medium text-gray-700 mb-1">{t('minutesRange')}</span>
              <div role="group" aria-labelledby="bulk-edit-repair-time" className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={43200}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  className={`${fieldClass} min-w-0`}
                  placeholder="30"
                  aria-label={t('minutes')}
                />
                <span className="text-gray-500">–</span>
                <input
                  type="number"
                  min={toOptionalInt(durationMinutes) ?? 1}
                  max={43200}
                  value={durationMaxMinutes}
                  onChange={(e) => setDurationMaxMinutes(e.target.value)}
                  className={`${fieldClass} min-w-0`}
                  placeholder="60"
                  aria-label={t('minutesUpTo')}
                />
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="bulk-edit-services-modal-starting-price-quot-fr-n-quot" className="block text-sm font-medium text-gray-700 mb-1">{t('fromPrice')}</label>
            <select id="bulk-edit-services-modal-starting-price-quot-fr-n-quot"
              value={priceIsFrom}
              onChange={(e) => setPriceIsFrom(e.target.value as '' | 'yes' | 'no')}
              className={fieldClass}
            >
              <option value="">{t('keep')}</option>
              <option value="yes">{t('fromYes')}</option>
              <option value="no">{t('fromNo')}</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 border-t border-gray-200 pt-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="bulk-edit-services-modal-campaign" className="block text-sm font-medium text-gray-700 mb-1">{t('campaign')}</label>
              <select id="bulk-edit-services-modal-campaign"
                value={campaignMode}
                onChange={(e) => setCampaignMode(e.target.value as 'keep' | 'price' | 'percentOff' | 'clear')}
                className={fieldClass}
              >
                <option value="keep">{t('keep')}</option>
                <option value="price">{t('campaignPrice')}</option>
                <option value="percentOff">{t('percentOff')}</option>
                <option value="clear">{t('removeCampaign')}</option>
              </select>
            </div>
            {(campaignMode === 'price' || campaignMode === 'percentOff') && (
              <div>
                <label htmlFor="bulk-edit-services-modal-campaign-value" className="block text-sm font-medium text-gray-700 mb-1">
                  {campaignMode === 'price' ? t('price') : t('percent')}
                </label>
                <input id="bulk-edit-services-modal-campaign-value"
                  type="number"
                  min={campaignMode === 'price' ? 0 : 1}
                  max={campaignMode === 'price' ? undefined : 90}
                  value={campaignValue}
                  onChange={(e) => setCampaignValue(e.target.value)}
                  className={fieldClass}
                  placeholder={campaignMode === 'price' ? '999' : '10'}
                />
              </div>
            )}
          </div>
          {(campaignMode === 'price' || campaignMode === 'percentOff') && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bulk-edit-services-modal-starts" className="block text-sm font-medium text-gray-700 mb-1">{t('starts')}</label>
                  <input id="bulk-edit-services-modal-starts" type="datetime-local" value={campaignStartsAt} onChange={(e) => setCampaignStartsAt(e.target.value)} className={fieldClass} />
                </div>
                <div>
                  <label htmlFor="bulk-edit-services-modal-ends" className="block text-sm font-medium text-gray-700 mb-1">{t('ends')}</label>
                  <input id="bulk-edit-services-modal-ends" type="datetime-local" value={campaignEndsAt} onChange={(e) => setCampaignEndsAt(e.target.value)} className={fieldClass} />
                </div>
              </div>
              <p className="text-xs text-gray-500">
                {t('campaignHint')}
                {campaignMode === 'percentOff' && ` ${t('percentHint')}`}
              </p>
            </>
          )}
        </div>

        {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{error}</div>}

        <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            {tc('cancel')}
          </Button>
          <Button onClick={apply} disabled={!hasChanges || isSaving} isLoading={isSaving}>
            {t('apply', { count })}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
