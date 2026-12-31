'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { serviceApi } from '@/lib/api';
import { Card, CardHeader, PageHeader, Pagination } from '@/components/legacy';
import { CoverageEntityTable } from '@/components/services/CoverageEntityTable';
import type { CoverageEntity, CoverageEntityQuery, CoverageSummary, PageMeta } from '@/types';
import { useLocaleTag } from '@/i18n/use-locale-tag';

type Gap = NonNullable<CoverageEntityQuery['gap']> | '';

// The top-level entities' type label when they share one ("Brand"), else null (a neutral word)
const sharedRootLabel = (summary: CoverageSummary | null) => {
  const labels = new Set(summary?.roots.map((root) => root.entityType ?? ''));
  const [only] = labels;
  return labels.size === 1 && only ? only : null;
};

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export default function CoveragePage() {
  const t = useTranslations('coverage');
  const { getToken } = useAuth();
  const [summary, setSummary] = useState<CoverageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [entities, setEntities] = useState<CoverageEntity[]>([]);
  const [pageMeta, setPageMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [loadedKey, setLoadedKey] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [rootId, setRootId] = useState('');
  const [gap, setGap] = useState<Gap>('');
  const [serviceTemplateId, setServiceTemplateId] = useState('');
  const [nodeTypeId, setNodeTypeId] = useState('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    serviceApi
      .getCoverage(token)
      .then((result) => {
        if (!cancelled) setSummary(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, t]);

  const query = useMemo<CoverageEntityQuery>(
    () => ({
      search: debouncedSearch.trim() || undefined,
      rootId: rootId || undefined,
      gap: gap || undefined,
      serviceTemplateId: serviceTemplateId || undefined,
      nodeTypeId: nodeTypeId || undefined,
    }),
    [debouncedSearch, rootId, gap, serviceTemplateId, nodeTypeId],
  );

  // Typing waits 300 ms before searching; any filter change starts at page 1
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [previousQuery, setPreviousQuery] = useState(query);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    setPage(1);
  }

  const requestKey = JSON.stringify({ ...query, page });
  const entitiesLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    // A response for a query that is no longer current is ignored
    let cancelled = false;
    serviceApi
      .getCoverageEntities(token, { ...query, page })
      .then((result) => {
        if (cancelled) return;
        setEntities(result.data);
        setPageMeta(result.meta);
        setLoadedKey(requestKey);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t('entitiesFailed'));
        setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, query, page, requestKey, t]);

  // The summary's rows set the list's filters
  const showFilter = (filter: { rootId?: string; gap?: Gap; serviceTemplateId?: string; nodeTypeId?: string }) => {
    setRootId(filter.rootId ?? '');
    setGap(filter.gap ?? '');
    setServiceTemplateId(filter.serviceTemplateId ?? '');
    setNodeTypeId(filter.nodeTypeId ?? '');
    document.getElementById('coverage-entities')?.scrollIntoView({ behavior: 'smooth' });
  };

  const rootLabel = sharedRootLabel(summary) ?? t('topLevel');
  // What the counted entities are, from their entity types ("Device")
  const entityLabel = summary?.entityTypes.map((type) => type.label).join(', ');

  const selectClass =
    'px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Link href="/services" className="text-sm text-blue-600 hover:text-blue-500">
            {t('back')}
          </Link>
        }
      />

      {error && <div className="p-4 rounded-lg bg-red-50 text-sm text-red-700">{error}</div>}

      {summary && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Stat label={entityLabel ? t('entitiesOf', { types: entityLabel }) : t('entities')} value={summary.entities} />
            <Stat
              label={t('withServices')}
              value={summary.withServices}
              detail={`${percent(summary.withServices, summary.entities)} %`}
            />
            <Stat
              label={t('withoutServices')}
              value={summary.entities - summary.withServices}
              onClick={() => showFilter({ gap: 'no-services' })}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card>
              <CardHeader title={t('byRoot', { root: rootLabel.toLowerCase() })} />
              <ul className="divide-y divide-gray-100">
                {summary.roots.map((root) => (
                  <li key={root.id}>
                    <button
                      type="button"
                      onClick={() => showFilter({ rootId: root.id, gap: root.withServices < root.entities ? 'no-services' : '' })}
                      className="w-full py-2 text-left hover:bg-gray-50"
                    >
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-gray-900">{root.name}</span>
                        <span className="text-gray-500">
                          {t('rootCount', { count: root.withServices, total: root.entities })}
                        </span>
                      </div>
                      <Bar value={percent(root.withServices, root.entities)} />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title={t('byType')} />
              <p className="mb-2 text-xs text-gray-500">{t('byTypeHint')}</p>
              <ul className="divide-y divide-gray-100">
                {summary.serviceTemplates.map((template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      onClick={() => showFilter({ gap: 'missing-type', serviceTemplateId: template.id })}
                      className="w-full py-2 flex justify-between text-sm text-left hover:bg-gray-50"
                    >
                      <span className="text-gray-900">{template.name}</span>
                      <span className="text-gray-500">{template.entities}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title={t('pagesWithout')} />
              <p className="mb-2 text-xs text-gray-500">{t('pagesWithoutHint')}</p>
              {summary.pagesWithoutServices.length === 0 ? (
                <p className="py-4 text-sm text-gray-500">{t('none')}</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {summary.pagesWithoutServices.map((row) => (
                    <li key={row.nodeTypeId}>
                      <button
                        type="button"
                        onClick={() => showFilter({ gap: 'no-services', nodeTypeId: row.nodeTypeId })}
                        className="w-full py-2 flex justify-between text-sm text-left hover:bg-gray-50"
                      >
                        <span className="text-gray-900">{row.label}</span>
                        <span className="text-gray-500">{row.pages}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      <Card>
        <div id="coverage-entities" className="flex flex-wrap gap-3 mb-4">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('search')}
            aria-label={t('searchLabel')}
            className={`${selectClass} flex-1 min-w-48`}
          />
          <select aria-label={rootLabel} value={rootId} onChange={(e) => setRootId(e.target.value)} className={selectClass}>
            <option value="">{t('anyRoot', { root: rootLabel.toLowerCase() })}</option>
            {summary?.roots.map((root) => (
              <option key={root.id} value={root.id}>
                {root.name}
              </option>
            ))}
          </select>
          <select aria-label={t('gap')} value={gap} onChange={(e) => setGap(e.target.value as Gap)} className={selectClass}>
            <option value="">{t('allEntities')}</option>
            <option value="no-services">{t('noServices')}</option>
            <option value="missing-type">{t('missingType')}</option>
          </select>
          <select
            aria-label={t('serviceType')}
            value={serviceTemplateId}
            onChange={(e) => setServiceTemplateId(e.target.value)}
            className={selectClass}
            disabled={gap === 'no-services'}
          >
            <option value="">{gap === 'missing-type' ? t('anyType') : t('allTypes')}</option>
            {summary?.serviceTemplates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
          <select aria-label={t('pageOfType')} value={nodeTypeId} onChange={(e) => setNodeTypeId(e.target.value)} className={selectClass}>
            <option value="">{t('withOrWithoutPages')}</option>
            {summary?.pagesWithoutServices.map((row) => (
              <option key={row.nodeTypeId} value={row.nodeTypeId}>
                {t('hasPage', { type: row.label })}
              </option>
            ))}
          </select>
        </div>

        <CoverageEntityTable
          entities={entities}
          serviceTemplates={summary?.serviceTemplates ?? []}
          rootLabel={rootLabel}
          isLoading={entitiesLoading}
        />
        {pageMeta && <Pagination meta={pageMeta} onPageChange={setPage} disabled={entitiesLoading} />}
      </Card>
    </div>
  );
}

function Stat({ label, value, detail, onClick }: { label: string; value: number; detail?: string; onClick?: () => void }) {
  const localeTag = useLocaleTag();
  const body = (
    <>
      <p className="text-sm font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">
        {value.toLocaleString(localeTag)}
        {detail && <span className="ml-2 text-sm font-normal text-gray-500">{detail}</span>}
      </p>
    </>
  );
  return (
    <Card>
      {onClick ? (
        <button type="button" onClick={onClick} className="w-full text-left">
          {body}
        </button>
      ) : (
        body
      )}
    </Card>
  );
}

function Bar({ value }: { value: number }) {
  return (
    <div className="mt-1 h-1.5 rounded-full bg-gray-100" role="presentation">
      <div className="h-1.5 rounded-full bg-green-500" style={{ width: `${value}%` }} />
    </div>
  );
}
