'use client';

import { useEffect, useState } from 'react';
import {
  TENANT_APPROVAL_LABELS,
  TENANT_FEATURE_LABELS,
  TENANT_PLANS,
  TenantApprovalValues,
  TenantFeatureValues,
  planOf,
} from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { signupReviewApi } from '@/lib/api';
import type { PageMeta, SignupReview, TenantApproval, TenantFeature } from '@/types';
import { Card, EmptyState, Modal, PageHeader, Pagination } from '@/components/ui';

/** "Chat Pro", or the features of a custom set */
function planLabel(features: readonly TenantFeature[]): string {
  const plan = planOf(features);
  if (plan) return TENANT_PLANS[plan].label;
  return features.length === 0 ? 'Settings only' : `Custom: ${features.join(', ')}`;
}

/**
 * Shops that signed up, waiting first (docs/design/signup-approval.md). Nobody of a
 * waiting or rejected shop can sign in. Tradeloom's operator (super admin) only.
 */
export default function SignupsPage() {
  const { getToken, user } = useAuth();
  const [approval, setApproval] = useState<TenantApproval>('pending');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ data: SignupReview[]; meta: PageMeta } | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [planFor, setPlanFor] = useState<SignupReview | null>(null);
  const requestKey = `${approval}|${page}|${reload}`;
  const [loadedKey, setLoadedKey] = useState('');
  const isLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    signupReviewApi
      .getPage(token, { approval, page, limit: 25 })
      .then((data) => {
        if (cancelled) return;
        setResult(data);
        setError('');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'The signups could not be loaded');
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, approval, page, requestKey]);

  const decide = async (signup: SignupReview, action: 'approve' | 'reject') => {
    const question =
      action === 'approve'
        ? `Approve ${signup.name}? ${signup.owner?.email ?? 'The owner'} can sign in at once and gets an email.`
        : `Reject ${signup.name}? Nobody of the shop can sign in; you can still approve it later. No email is sent.`;
    if (!window.confirm(question)) return;
    const token = getToken();
    if (!token) return;
    setBusyId(signup.id);
    try {
      await signupReviewApi[action](token, signup.id);
      setReload((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The signup could not be changed');
    } finally {
      setBusyId(null);
    }
  };

  if (user && user.role !== 'SUPER_ADMIN') {
    return <EmptyState title="Not available" description="Signups are for Tradeloom's operator." />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Signups"
        description="Shops that signed up on Tradeloom. Nobody of a waiting or rejected shop can sign in; approving lets the owner in and emails them."
      />

      <Card>
        <div className="flex rounded-lg border border-gray-300 overflow-hidden text-sm w-fit mb-4" role="tablist">
          {TenantApprovalValues.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={approval === value}
              onClick={() => {
                setApproval(value);
                setPage(1);
              }}
              className={`px-3 py-1.5 ${approval === value ? 'bg-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {TENANT_APPROVAL_LABELS[value]}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-700 border border-red-200">{error}</div>
        )}

        {isLoading && !result ? (
          <p className="text-sm text-gray-500">Loading…</p>
        ) : !result || result.data.length === 0 ? (
          <EmptyState
            title={approval === 'pending' ? 'No signups waiting' : 'No signups'}
            description="New signups appear here; you also get an email for each."
          />
        ) : (
          <div className={isLoading ? 'opacity-60' : ''}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b border-gray-200">
                  <th className="py-2 pr-4 font-medium">Shop</th>
                  <th className="py-2 pr-4 font-medium">Signed up by</th>
                  <th className="py-2 pr-4 font-medium">Plan</th>
                  <th className="py-2 pr-4 font-medium">Signed up</th>
                  {approval !== 'pending' && <th className="py-2 pr-4 font-medium">Decided</th>}
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {result.data.map((signup) => (
                  <tr key={signup.id} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-4">
                      <p className="font-medium text-gray-900">{signup.name}</p>
                      <p className="text-gray-500">{signup.slug}</p>
                    </td>
                    <td className="py-2 pr-4 text-gray-700">
                      {signup.owner ? (
                        <>
                          <p>
                            {signup.owner.firstName} {signup.owner.lastName}
                          </p>
                          <p className="text-gray-500">{signup.owner.email}</p>
                        </>
                      ) : (
                        <span className="text-gray-400">No owner</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-gray-700">
                      <p>{planLabel(signup.features)}</p>
                      <button
                        type="button"
                        onClick={() => setPlanFor(signup)}
                        className="text-blue-600 hover:text-blue-500"
                      >
                        Change plan
                      </button>
                    </td>
                    <td className="py-2 pr-4 text-gray-600 whitespace-nowrap">
                      {new Date(signup.createdAt).toLocaleString()}
                    </td>
                    {approval !== 'pending' && (
                      <td className="py-2 pr-4 text-gray-600 whitespace-nowrap">
                        {signup.reviewedAt ? new Date(signup.reviewedAt).toLocaleString() : '—'}
                      </td>
                    )}
                    <td className="py-2 text-right whitespace-nowrap space-x-2">
                      {signup.approval !== 'approved' && (
                        <button
                          type="button"
                          disabled={busyId === signup.id}
                          onClick={() => decide(signup, 'approve')}
                          className="px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50"
                        >
                          Approve
                        </button>
                      )}
                      {signup.approval === 'pending' && (
                        <button
                          type="button"
                          disabled={busyId === signup.id}
                          onClick={() => decide(signup, 'reject')}
                          className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />
          </div>
        )}
      </Card>

      {planFor && (
        <PlanModal
          signup={planFor}
          onClose={() => setPlanFor(null)}
          onSaved={() => {
            setPlanFor(null);
            setReload((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}

/** A shop's plan: pick one, or tick features for a custom set. Takes effect on the shop's next request. */
function PlanModal({
  signup,
  onClose,
  onSaved,
}: {
  signup: SignupReview;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { getToken } = useAuth();
  const [features, setFeatures] = useState<TenantFeature[]>(signup.features);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const plan = planOf(features);

  const toggle = (feature: TenantFeature) =>
    setFeatures((current) =>
      current.includes(feature) ? current.filter((value) => value !== feature) : [...current, feature],
    );

  const save = async () => {
    const token = getToken();
    if (!token) return;
    setSaving(true);
    setError('');
    try {
      await signupReviewApi.setFeatures(token, signup.id, features);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The plan could not be saved');
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Plan of ${signup.name}`} size="md">
      <div className="space-y-5 text-sm">
        <fieldset className="space-y-2">
          <legend className="font-medium text-gray-900 mb-1">Plan</legend>
          {(Object.keys(TENANT_PLANS) as (keyof typeof TENANT_PLANS)[]).map((key) => (
            <label key={key} className="flex items-center gap-2">
              <input
                type="radio"
                name="plan"
                checked={plan === key}
                onChange={() => setFeatures([...TENANT_PLANS[key].features])}
              />
              <span>{TENANT_PLANS[key].label}</span>
            </label>
          ))}
          {plan === null && <p className="text-gray-500">Custom set</p>}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="font-medium text-gray-900 mb-1">Features</legend>
          {TenantFeatureValues.map((feature) => (
            <label key={feature} className="flex items-center gap-2">
              <input type="checkbox" checked={features.includes(feature)} onChange={() => toggle(feature)} />
              <span>{TENANT_FEATURE_LABELS[feature]}</span>
            </label>
          ))}
          <p className="text-gray-500">Settings, team and the dashboard are in every plan.</p>
        </fieldset>

        {error && <p className="text-red-700">{error}</p>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Save plan
          </button>
        </div>
      </div>
    </Modal>
  );
}
