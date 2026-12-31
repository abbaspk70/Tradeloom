'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { tradeInApi } from '@/lib/api';
import { Button, Modal } from '@/components/legacy';
import {
  REQUEST_STATUSES,
  RETURN_METHODS,
  canNotify,
  formToUpdate,
  formatKr,
  requestToForm,
  type RequestForm,
} from './trade-in-request';
import { RequestEmails } from './RequestEmails';
import { TRADE_IN_CUSTOMER_NOTE_MAX_LENGTH } from '@tradeloom/contracts';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import type { TradeInRequest, TradeInRequestStatus } from '@/types';

interface RequestModalProps {
  id: string;
  getToken: () => string | null;
  onError: (message: string) => void;
  onClose: () => void;
  // After a save or delete, so the list shows it
  onChanged: () => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

/** One request: the customer, how to pay, each device as described; status, final prices and a note. */
export function RequestModal({ id, getToken, onError, onClose, onChanged }: RequestModalProps) {
  const t = useTranslations('tradeIn');
  const tc = useTranslations('common');
  const localeTag = useLocaleTag();
  const formatDate = (iso: string) => new Date(iso).toLocaleDateString(localeTag, { timeZone: SHOP_TIME_ZONE });
  const kr = (amount: number) => formatKr(amount, localeTag);
  const [request, setRequest] = useState<TradeInRequest | null>(null);
  const [form, setForm] = useState<RequestForm | null>(null);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    tradeInApi
      .getRequest(token, id)
      .then((loaded) => {
        if (cancelled) return;
        setRequest(loaded);
        setForm(requestToForm(loaded));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onError(message(err, t('request.loadFailed')));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, onClose, onError, t]);

  const save = () => {
    const token = getToken();
    if (!token || !request || !form) return;
    const update = formToUpdate(request, form);
    if ('problem' in update) {
      setFormError(t(`requestForm.${update.problem}`, { device: update.device ?? '' }));
      return;
    }
    setFormError(null);
    setBusy('save');
    tradeInApi
      .updateRequest(token, id, update)
      .then((saved) => {
        setRequest(saved);
        setForm(requestToForm(saved));
        onChanged();
      })
      .catch((err: unknown) => setFormError(message(err, t('request.saveFailed'))))
      .finally(() => setBusy(null));
  };

  const remove = () => {
    const token = getToken();
    if (!token || !request) return;
    if (!confirm(t('request.confirmDelete', { number: request.number }))) return;
    setBusy('delete');
    tradeInApi
      .deleteRequest(token, id)
      .then(() => {
        onChanged();
        onClose();
      })
      .catch((err: unknown) => {
        setFormError(message(err, t('request.deleteFailed')));
        setBusy(null);
      });
  };

  const title = request ? t('request.title', { number: request.number }) : t('request.titleLoading');
  return (
    <Modal isOpen onClose={onClose} title={title} size="3xl">
      {!request || !form ? (
        <p className="text-sm text-gray-500">{tc('loading')}</p>
      ) : (
        <div className="space-y-6 text-sm">
          <div className="text-gray-600">
            {t('request.received', { date: new Date(request.createdAt).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE }) })}
            {request.erasesAt && <> · {t('request.erasesOn', { date: formatDate(request.erasesAt) })}</>}
            {request.erasedAt && <> · {t('request.erasedOn', { date: formatDate(request.erasedAt) })}</>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <section className="space-y-1">
              <h3 className="font-medium text-gray-900">{t('request.customer')}</h3>
              {request.erasedAt ? (
                <p className="text-gray-500 italic">{t('request.erased')}</p>
              ) : (
                <>
                  <p>{request.customerName}</p>
                  <p>
                    <a href={`mailto:${request.email}`} className="text-indigo-700 hover:underline">
                      {request.email}
                    </a>
                  </p>
                  <p>{request.phone}</p>
                  <p className="text-gray-600">
                    {request.street}, {request.postalCode} {request.city}
                  </p>
                  {request.shopifyCustomerId && (
                    <p className="text-xs text-gray-500">{t('request.storeCustomer', { id: request.shopifyCustomerId })}</p>
                  )}
                </>
              )}
            </section>
            <section className="space-y-1">
              <h3 className="font-medium text-gray-900">{t('request.payout', { method: t(`payout.${request.payoutMethod}`) })}</h3>
              {request.payout?.swishNumber && <p>{t('request.swishNumber', { number: request.payout.swishNumber })}</p>}
              {request.payout?.clearingNumber && (
                <p>
                  {t('request.account', { clearing: request.payout.clearingNumber, account: request.payout.accountNumber ?? '' })}
                </p>
              )}
              {request.payoutMethod === 'store_credit' && (
                <p className="text-gray-600">{t('request.giftCard')}</p>
              )}
              {request.erasedAt && request.payoutMethod !== 'store_credit' && (
                <p className="text-gray-500 italic">{t('request.erased')}</p>
              )}
            </section>
          </div>

          <section className="space-y-3">
            <h3 className="font-medium text-gray-900">{t('request.devices')}</h3>
            {request.devices.map((device) => (
              <div key={device.id} className="border border-gray-200 rounded-lg p-3 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-medium">
                    {device.deviceName}
                    {device.storage && <span className="text-gray-600"> · {device.storage}</span>}
                    {device.attributes.map((a) => (
                      <span key={a.label} className="text-gray-600">
                        {' '}
                        · {a.value}
                      </span>
                    ))}
                  </div>
                  <div className="text-gray-600">
                    {t.rich('request.baseOffer', { base: kr(device.basePrice), offer: kr(device.offer), strong: (chunks) => <strong>{chunks}</strong> })}
                  </div>
                </div>
                <ul className="text-gray-700 space-y-0.5">
                  {device.answers.map((a) => (
                    <li key={a.question}>
                      {a.question}: {a.answers.join(', ')}
                      {a.percent > 0 && <span className="text-gray-500"> (−{a.percent} %)</span>}
                    </li>
                  ))}
                </ul>
                <label className="flex items-center gap-2">
                  <span className="text-gray-700">{t('request.finalPrice')}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.finalPrices[device.id] ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, finalPrices: { ...form.finalPrices, [device.id]: e.target.value } })
                    }
                    placeholder={t('request.finalPricePlaceholder')}
                    className="w-32 px-2 py-1 border border-gray-300 rounded"
                  />
                  <span className="text-gray-600">kr</span>
                </label>
              </div>
            ))}
            <p className="text-gray-700">
              {t.rich('request.offerTotal', { offer: kr(request.offerTotal), strong: (chunks) => <strong>{chunks}</strong> })}
              {request.finalTotal !== null && (
                <>
                  {' '}
                  · {t.rich('request.finalTotal', { total: kr(request.finalTotal), strong: (chunks) => <strong>{chunks}</strong> })}
                </>
              )}
            </p>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="block font-medium text-gray-900">{t('request.status')}</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TradeInRequestStatus })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                >
                  {REQUEST_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`status.${s}`)}
                    </option>
                  ))}
                </select>
              </label>
              {form.status === 'returned' && (
                <fieldset className="space-y-1">
                  <legend className="text-gray-700">{t('request.howBack')}</legend>
                  {RETURN_METHODS.map((method) => (
                    <label key={method} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="returnMethod"
                        checked={form.returnMethod === method}
                        onChange={() => setForm({ ...form, returnMethod: method })}
                      />
                      {t(`returnMethod.${method}`)}
                    </label>
                  ))}
                </fieldset>
              )}
              {canNotify(request, form.status) && (
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.notifyCustomer}
                    onChange={(e) => setForm({ ...form, notifyCustomer: e.target.checked })}
                  />
                  <span>
                    {t('request.notify')}
                    <span className="block text-xs text-gray-500">
                      {t('request.notifyHint')}
                    </span>
                  </span>
                </label>
              )}
            </div>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="block font-medium text-gray-900">{t('request.customerNote')}</span>
                <textarea
                  value={form.customerNote}
                  onChange={(e) => setForm({ ...form, customerNote: e.target.value })}
                  rows={2}
                  maxLength={TRADE_IN_CUSTOMER_NOTE_MAX_LENGTH}
                  placeholder={t('request.customerNotePlaceholder')}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
                <span className="block text-xs text-gray-500">{t('request.customerNoteHint')}</span>
              </label>
              <label className="block space-y-1">
                <span className="block font-medium text-gray-900">{t('request.note')}</span>
                <textarea
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  rows={2}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </label>
            </div>
          </section>

          {/* Remounted after each save, so an email the save queued shows */}
          <RequestEmails key={request.updatedAt} requestId={id} getToken={getToken} />

          {formError && <p className="text-red-600">{formError}</p>}

          <div className="flex justify-between gap-2">
            <Button variant="danger" onClick={remove} disabled={busy !== null}>
              {busy === 'delete' ? t('request.deleting') : t('request.delete')}
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
                {t('request.close')}
              </Button>
              <Button onClick={save} disabled={busy !== null}>
                {busy === 'save' ? tc('saving') : tc('save')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
