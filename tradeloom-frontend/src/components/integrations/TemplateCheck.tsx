'use client';

import React, { useState } from 'react';
import type { TemplateCheck as Report, TemplateMismatch } from '@tradeloom/contracts';
import { shopifyApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui';

const RECORD_LABELS: Record<TemplateMismatch['resourceType'], string> = {
  entity: 'Entity',
  node: 'Page',
  service: 'Service',
};

const templateLabel = (suffix: string | null) => (suffix ? suffix : 'default');

/**
 * Store entries whose template is not the one their type's sync target config names.
 * Reads the store on demand (a few seconds per hundred entries) and changes nothing.
 */
export function TemplateCheck({ connectionId }: { connectionId: string }) {
  const { getToken } = useAuth();
  const [report, setReport] = useState<Report | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState('');

  const runCheck = async () => {
    const token = getToken();
    if (!token) return;
    setIsChecking(true);
    setError('');
    try {
      setReport(await shopifyApi.getTemplateCheck(token, connectionId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The store could not be checked');
    } finally {
      setIsChecking(false);
    }
  };

  const mismatches = report?.mismatches ?? [];

  return (
    <div className="bg-white shadow rounded-lg p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-lg font-medium text-gray-900">Templates in the store</h3>
          <p className="text-sm text-gray-500 mt-1">
            Compares the template every synced entry has in Shopify with the one its type names above. Reads the
            store only; nothing is changed. Takes a minute or two for a few thousand entries.
          </p>
        </div>
        <Button variant="secondary" onClick={runCheck} disabled={isChecking}>
          {isChecking ? 'Checking…' : 'Check the store'}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {report && (
        <p className="text-sm text-gray-700">
          {report.checked} entries checked, {mismatches.length} with another template
          {report.notInStore > 0 && `; ${report.notInStore} synced entries are no longer in Shopify`}.
        </p>
      )}

      {mismatches.length > 0 && (
        <div className="border border-gray-200 rounded-lg max-h-[32rem] overflow-y-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 sticky top-0">
              <tr>
                <th className="px-4 py-2 text-left font-medium text-gray-500">Record</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">Type</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">In the store</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">Type names</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">What a sync does</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {mismatches.map((row) => (
                <tr key={`${row.resourceType}:${row.resourceId}:${row.targetType}`}>
                  <td className="px-4 py-2">
                    <div className="text-gray-900">{row.name}</div>
                    <div className="text-xs text-gray-500">
                      {RECORD_LABELS[row.resourceType]} · {row.targetType}
                      {row.handle && ` · ${row.handle}`}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-gray-700">{row.typeKey ?? '-'}</td>
                  <td className="px-4 py-2 font-mono text-gray-700">{templateLabel(row.actual)}</td>
                  <td className="px-4 py-2 font-mono text-gray-700">{row.expected ?? 'none'}</td>
                  <td className="px-4 py-2 text-gray-600">
                    {row.expected
                      ? `Sets ${row.expected} at its next sync`
                      : `Leaves ${templateLabel(row.actual)}: its type names no template`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
