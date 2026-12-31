'use client';

import React, { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import type { TemplateCheck as Report, TemplateMismatch } from '@tradeloom/contracts';
import { shopifyApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/legacy';


/**
 * Store entries whose template is not the one their type's sync target config names.
 * Reads the store on demand (a few seconds per hundred entries) and changes nothing.
 */
export function TemplateCheck({ connectionId }: { connectionId: string }) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationMappings.templateCheck');
  const labels = useIntegrationLabels();
  const templateLabel = (suffix: string | null) => (suffix ? suffix : t('default'));
  const recordLabel = (type: TemplateMismatch['resourceType']) => labels.resourceType(type);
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
      setError(err instanceof Error ? err.message : t('failed'));
    } finally {
      setIsChecking(false);
    }
  };

  const mismatches = report?.mismatches ?? [];

  return (
    <div className="bg-white shadow rounded-lg p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-medium text-gray-900">{t('title')}</h2>
          <p className="text-sm text-gray-500 mt-1">{t('intro')}</p>
        </div>
        <Button variant="secondary" onClick={runCheck} disabled={isChecking}>
          {isChecking ? t('checking') : t('check')}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {report && (
        <p className="text-sm text-gray-700">
          {t('summary', { checked: report.checked, mismatches: mismatches.length })}
          {report.notInStore > 0 && t('notInStore', { count: report.notInStore })}.
        </p>
      )}

      {mismatches.length > 0 && (
        <div className="border border-gray-200 rounded-lg max-h-[32rem] overflow-y-auto">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 sticky top-0">
              <tr>
                <th className="px-4 py-2 text-left font-medium text-gray-500">{t('record')}</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">{t('type')}</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">{t('inStore')}</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">{t('typeNames')}</th>
                <th className="px-4 py-2 text-left font-medium text-gray-500">{t('whatSyncDoes')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {mismatches.map((row) => (
                <tr key={`${row.resourceType}:${row.resourceId}:${row.targetType}`}>
                  <td className="px-4 py-2">
                    <div className="text-gray-900">{row.name}</div>
                    <div className="text-xs text-gray-500">
                      {recordLabel(row.resourceType)} · {labels.targetType(row.targetType)}
                      {row.handle && ` · ${row.handle}`}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-gray-700">{row.typeKey ?? '–'}</td>
                  <td className="px-4 py-2 font-mono text-gray-700">{templateLabel(row.actual)}</td>
                  <td className="px-4 py-2 font-mono text-gray-700">{row.expected ?? t('none')}</td>
                  <td className="px-4 py-2 text-gray-600">
                    {row.expected
                      ? t('sets', { template: row.expected })
                      : t('leaves', { template: templateLabel(row.actual) })}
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
