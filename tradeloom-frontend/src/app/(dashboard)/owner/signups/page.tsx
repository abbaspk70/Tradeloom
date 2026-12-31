'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import { TENANT_APPROVAL_LABELS, TenantApprovalValues } from '@tradeloom/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { ownerApi, signupReviewApi } from '@/lib/api';
import type { PageMeta, SignupReview, TenantApproval } from '@/types';
import { Card, EmptyState, PageHeader, Pagination } from '@/components/legacy';
import { shopPlanText } from '@/components/owner/owner-labels';
import { ShopPlanModal } from '@/components/owner/ShopPlanModal';

/**
 * Shops that signed up, waiting first (docs/design/signup-approval.md). Nobody of a
 * waiting or rejected shop can sign in. Tradeloom's operator (super admin) only; in the
 * owner area (/owner/signups, docs/design/billing.md § 1), /signups redirects here.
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
  // Owner → Plans → Billing settings: off, a shop opens when its owner confirms the email
  const [byHand, setByHand] = useState<boolean | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    ownerApi
      .getBillingSettings(token)
      .then((settings) => {
        if (!cancelled) setByHand(settings.approveSignupsByHand);
      })
      // Only a note: the list works without it
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [getToken]);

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
    return <EmptyState title="Not available" description={`Signups are for ${BRAND_NAME}'s operator.`} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Signups"
        description={`Shops that signed up on ${BRAND_NAME}. Nobody of a waiting or rejected shop can sign in; approving lets the owner in and emails them.`}
      />

      {byHand === false && (
        <p className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          Signups are not approved by hand: a waiting shop opens on its own when its owner confirms the email. You can
          still approve or reject one here. Change it under Plans → Billing settings.
        </p>
      )}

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
                  <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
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
                          {signup.owner.emailConfirmed ? (
                            <p className="text-xs text-green-700">Email confirmed</p>
                          ) : (
                            <p className="text-xs text-amber-700">Email not confirmed yet</p>
                          )}
                        </>
                      ) : (
                        <span className="text-gray-500">No owner</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-gray-700">
                      <p>{shopPlanText(signup.plan).name}</p>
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
                          className="px-3 py-1.5 rounded-lg bg-green-700 text-white hover:bg-green-800 disabled:opacity-50"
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
        <ShopPlanModal
          shop={planFor}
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
