'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';
import { LOG_LEVELS } from '@tradeloom/contracts';
import { Card, Pagination } from '@/components/legacy';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, integrationLogApi } from '@/lib/api';
import type { IntegrationLog, LogLevel, PageMeta } from '@/types';

interface IntegrationLogListProps {
  onError: (message: string) => void;
}

interface LogPage {
  key: string;
  logs: IntegrationLog[];
  meta: PageMeta | null;
}

const levelStyles: Record<string, { bg: string; icon: string }> = {
  info: { bg: 'bg-blue-50 border-blue-200 text-blue-800', icon: 'ℹ️' },
  warning: { bg: 'bg-yellow-50 border-yellow-200 text-yellow-800', icon: '⚠️' },
  error: { bg: 'bg-red-50 border-red-200 text-red-800', icon: '❌' },
};

function formatDate(dateString: string | undefined, localeTag: string): string {
  if (!dateString) return '–';
  return new Date(dateString).toLocaleString(localeTag, { timeZone: SHOP_TIME_ZONE });
}

export function IntegrationLogList({ onError }: IntegrationLogListProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrations');
  const localeTag = useLocaleTag();
  const [level, setLevel] = useState<LogLevel | ''>('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<LogPage | null>(null);
  const key = JSON.stringify({ level, page });

  // Fetched in the effect with a cancel flag so a slow old page cannot overwrite a newer one
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    integrationLogApi
      .getPage(token, { page, level: level || undefined })
      .then((response) => {
        if (!cancelled) setResult({ key, logs: response.data, meta: response.meta });
      })
      .catch((err) => {
        if (cancelled) return;
        setResult({ key, logs: [], meta: null });
        onError(err instanceof ApiError ? err.message : t('logs.loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, level, page, key, t]);

  const isLoading = result?.key !== key;
  const logs = result?.logs ?? [];

  const filters = (
    <div className="mb-4 flex items-center gap-4">
      <div>
        <label htmlFor="integration-log-list-level" className="block text-xs font-medium text-gray-700 mb-1">{t('logs.level')}</label>
        <select id="integration-log-list-level"
          value={level}
          onChange={(e) => {
            setLevel(e.target.value as LogLevel | '');
            setPage(1);
          }}
          className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
        >
          <option value="">{t('logs.allLevels')}</option>
          {LOG_LEVELS.map((value) => (
            <option key={value} value={value}>{t(`logs.levels.${value}`)}</option>
          ))}
        </select>
      </div>
    </div>
  );

  if (isLoading && logs.length === 0) {
    return (
      <div>
        {filters}
        <Card>
          <div className="animate-pulse space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="p-3 border rounded-lg">
                <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
                <div className="h-3 bg-gray-200 rounded w-1/2"></div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div>
        {filters}
        <Card className="text-center py-12">
        <div className="text-gray-500">
          <svg className="mx-auto h-12 w-12 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <p className="mt-4 text-sm font-medium">{t('logs.none')}</p>
          <p className="mt-1 text-sm text-gray-500">
            {level ? t('logs.noneWithLevel', { level: t(`logs.levels.${level}`) }) : t('logs.noneHint')}
          </p>
        </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
    {filters}
    <Card padding="sm">
      <div className="space-y-2">
        {logs.map((log) => {
          const style = levelStyles[log.level] || levelStyles.info;
          return (
            <div
              key={log.id}
              className={`p-3 rounded-lg border ${style.bg}`}
            >
              <div className="flex items-start gap-2">
                <span className="flex-shrink-0" role="img" aria-label={t(`logs.levels.${log.level}`)}>{style.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium uppercase">{log.provider}</span>
                    {log.resourceType && (
                      <span className="text-xs opacity-75">
                        {t.has(`resourceTypes.${log.resourceType}` as never) ? t(`resourceTypes.${log.resourceType}` as never) : log.resourceType}
                        {log.resourceId && ` #${log.resourceId.slice(0, 8)}`}
                      </span>
                    )}
                    <span className="text-xs opacity-60 ml-auto">
                      {formatDate(log.createdAt, localeTag)}
                    </span>
                  </div>
                  <p className="text-sm mt-1">{log.message}</p>
                  {log.payload && Object.keys(log.payload).length > 0 && (
                    <details className="mt-2">
                      <summary className="text-xs cursor-pointer opacity-60 hover:opacity-100">
                        {t('logs.details')}
                      </summary>
                      <pre className="mt-1 text-xs bg-white/50 p-2 rounded overflow-x-auto">
                        {JSON.stringify(log.payload, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

    </Card>
    {result?.meta && <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />}
    </div>
  );
}

