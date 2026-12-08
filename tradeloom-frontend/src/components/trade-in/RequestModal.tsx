'use client';

import { useEffect, useState } from 'react';
import { tradeInApi } from '@/lib/api';
import { Button, Modal } from '@/components/ui';
import {
  PAYOUT_LABELS,
  RETURN_METHOD_LABELS,
  STATUS_LABELS,
  canNotify,
  formToUpdate,
  formatKr,
  requestToForm,
  type RequestForm,
} from './trade-in-request';
import { RequestEmails } from './RequestEmails';
import { TRADE_IN_CUSTOMER_NOTE_MAX_LENGTH } from '@tradeloom/contracts';
import type { TradeInRequest, TradeInRequestStatus, TradeInReturnMethod } from '@/types';

interface RequestModalProps {
  id: string;
  getToken: () => string | null;
  onError: (message: string) => void;
  onClose: () => void;
  // After a save or delete, so the list shows it
  onChanged: () => void;
}

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);
const STATUSES = Object.keys(STATUS_LABELS) as TradeInRequestStatus[];
const RETURN_METHODS = Object.keys(RETURN_METHOD_LABELS) as TradeInReturnMethod[];
const formatDate = (iso: string) => new Date(iso).toLocaleDateString('sv-SE');

/** One request: the customer, how to pay, each device as described; status, final prices and a note. */
export function RequestModal({ id, getToken, onError, onClose, onChanged }: RequestModalProps) {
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
        onError(message(err, 'Failed to load the request'));
        onClose();
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, id, onClose, onError]);

  const save = () => {
    const token = getToken();
    if (!token || !request || !form) return;
    const update = formToUpdate(request, form);
    if (typeof update === 'string') {
      setFormError(update);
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
      .catch((err: unknown) => setFormError(message(err, 'Failed to save the request')))
      .finally(() => setBusy(null));
  };

  const remove = () => {
    const token = getToken();
    if (!token || !request) return;
    if (!confirm(`Delete request ${request.number} and everything in it? This cannot be undone.`)) return;
    setBusy('delete');
    tradeInApi
      .deleteRequest(token, id)
      .then(() => {
        onChanged();
        onClose();
      })
      .catch((err: unknown) => {
        setFormError(message(err, 'Failed to delete the request'));
        setBusy(null);
      });
  };

  const title = request ? `Trade-in request ${request.number}` : 'Trade-in request';
  return (
    <Modal isOpen onClose={onClose} title={title} size="3xl">
      {!request || !form ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : (
        <div className="space-y-6 text-sm">
          <div className="text-gray-600">
            Received {new Date(request.createdAt).toLocaleString('sv-SE')}
            {request.erasesAt && <> · personal data is erased on {formatDate(request.erasesAt)}</>}
            {request.erasedAt && <> · personal data erased on {formatDate(request.erasedAt)}</>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <section className="space-y-1">
              <h3 className="font-medium text-gray-900">Customer</h3>
              {request.erasedAt ? (
                <p className="text-gray-400 italic">Erased</p>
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
                    <p className="text-xs text-gray-500">Store customer {request.shopifyCustomerId}</p>
                  )}
                </>
              )}
            </section>
            <section className="space-y-1">
              <h3 className="font-medium text-gray-900">Payout: {PAYOUT_LABELS[request.payoutMethod]}</h3>
              {request.payout?.swishNumber && <p>Swish number {request.payout.swishNumber}</p>}
              {request.payout?.clearingNumber && (
                <p>
                  Clearing {request.payout.clearingNumber}, account {request.payout.accountNumber}
                </p>
              )}
              {request.payoutMethod === 'store_credit' && (
                <p className="text-gray-600">Issue a gift card in Shopify when the request is paid.</p>
              )}
              {request.erasedAt && request.payoutMethod !== 'store_credit' && (
                <p className="text-gray-400 italic">Erased</p>
              )}
            </section>
          </div>

          <section className="space-y-3">
            <h3 className="font-medium text-gray-900">Devices</h3>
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
                    Base {formatKr(device.basePrice)} · offer <strong>{formatKr(device.offer)}</strong>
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
                  <span className="text-gray-700">Final price</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.finalPrices[device.id] ?? ''}
                    onChange={(e) =>
                      setForm({ ...form, finalPrices: { ...form.finalPrices, [device.id]: e.target.value } })
                    }
                    placeholder="after checking"
                    className="w-32 px-2 py-1 border border-gray-300 rounded"
                  />
                  <span className="text-gray-600">kr</span>
                </label>
              </div>
            ))}
            <p className="text-gray-700">
              Offer total <strong>{formatKr(request.offerTotal)}</strong>
              {request.finalTotal !== null && (
                <>
                  {' '}
                  · final total <strong>{formatKr(request.finalTotal)}</strong>
                </>
              )}
            </p>
          </section>

          <section className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="block font-medium text-gray-900">Status</span>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as TradeInRequestStatus })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              {form.status === 'returned' && (
                <fieldset className="space-y-1">
                  <legend className="text-gray-700">How does the device go back?</legend>
                  {RETURN_METHODS.map((method) => (
                    <label key={method} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="returnMethod"
                        checked={form.returnMethod === method}
                        onChange={() => setForm({ ...form, returnMethod: method })}
                      />
                      {RETURN_METHOD_LABELS[method]}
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
                    Notify the customer by email
                    <span className="block text-xs text-gray-500">
                      Sent once per status; untick to correct a status without an email.
                    </span>
                  </span>
                </label>
              )}
            </div>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="block font-medium text-gray-900">Note to the customer</span>
                <textarea
                  value={form.customerNote}
                  onChange={(e) => setForm({ ...form, customerNote: e.target.value })}
                  rows={2}
                  maxLength={TRADE_IN_CUSTOMER_NOTE_MAX_LENGTH}
                  placeholder="Why the final price is lower, e.g. a cracked screen"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
                <span className="block text-xs text-gray-500">In the email when the final price is lower than the offer.</span>
              </label>
              <label className="block space-y-1">
                <span className="block font-medium text-gray-900">Note (only for the shop)</span>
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
              {busy === 'delete' ? 'Deleting…' : 'Delete'}
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose} disabled={busy !== null}>
                Close
              </Button>
              <Button onClick={save} disabled={busy !== null}>
                {busy === 'save' ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
