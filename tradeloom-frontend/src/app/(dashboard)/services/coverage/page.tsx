'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { serviceApi } from '@/lib/api';
import { Card, CardHeader, PageHeader, Pagination } from '@/components/ui';
import { CoverageDeviceTable } from '@/components/services/CoverageDeviceTable';
import type { CoverageDevice, CoverageDeviceQuery, CoverageSummary, PageMeta } from '@/types';

type Gap = NonNullable<CoverageDeviceQuery['gap']> | '';

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export default function CoveragePage() {
  const { getToken } = useAuth();
  const [summary, setSummary] = useState<CoverageSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [devices, setDevices] = useState<CoverageDevice[]>([]);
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
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load coverage');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken]);

  const query = useMemo<CoverageDeviceQuery>(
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
  const devicesLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    // A response for a query that is no longer current is ignored
    let cancelled = false;
    serviceApi
      .getCoverageDevices(token, { ...query, page })
      .then((result) => {
        if (cancelled) return;
        setDevices(result.data);
        setPageMeta(result.meta);
        setLoadedKey(requestKey);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load devices');
        setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, query, page, requestKey]);

  // The summary's rows set the list's filters
  const showFilter = (filter: { rootId?: string; gap?: Gap; serviceTemplateId?: string; nodeTypeId?: string }) => {
    setRootId(filter.rootId ?? '');
    setGap(filter.gap ?? '');
    setServiceTemplateId(filter.serviceTemplateId ?? '');
    setNodeTypeId(filter.nodeTypeId ?? '');
    document.getElementById('coverage-devices')?.scrollIntoView({ behavior: 'smooth' });
  };

  const selectClass =
    'px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <PageHeader
        title="Repair coverage"
        description="Which devices offer repairs, and where repair types or pages are missing. Counts only active repairs of active types."
        actions={
          <Link href="/services" className="text-sm text-blue-600 hover:text-blue-500">
            ← Services
          </Link>
        }
      />

      {error && <div className="p-4 rounded-lg bg-red-50 text-sm text-red-700">{error}</div>}

      {summary && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Stat label="Devices" value={summary.devices} />
            <Stat
              label="With repairs"
              value={summary.withRepairs}
              detail={`${percent(summary.withRepairs, summary.devices)} %`}
            />
            <Stat
              label="Without repairs"
              value={summary.devices - summary.withRepairs}
              onClick={() => showFilter({ gap: 'no-repairs' })}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card>
              <CardHeader title="By brand" />
              <ul className="divide-y divide-gray-100">
                {summary.roots.map((root) => (
                  <li key={root.id}>
                    <button
                      type="button"
                      onClick={() => showFilter({ rootId: root.id, gap: root.withRepairs < root.devices ? 'no-repairs' : '' })}
                      className="w-full py-2 text-left hover:bg-gray-50"
                    >
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-gray-900">{root.name}</span>
                        <span className="text-gray-500">
                          {root.withRepairs} of {root.devices}
                        </span>
                      </div>
                      <Bar value={percent(root.withRepairs, root.devices)} />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="By repair type" />
              <p className="mb-2 text-xs text-gray-500">Devices offering it; select one to see the devices with repairs that lack it.</p>
              <ul className="divide-y divide-gray-100">
                {summary.serviceTemplates.map((template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      onClick={() => showFilter({ gap: 'missing-type', serviceTemplateId: template.id })}
                      className="w-full py-2 flex justify-between text-sm text-left hover:bg-gray-50"
                    >
                      <span className="text-gray-900">{template.name}</span>
                      <span className="text-gray-500">{template.devices}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Pages without repairs" />
              <p className="mb-2 text-xs text-gray-500">Active pages linked to a device that offers no repair, per page type.</p>
              {summary.pagesWithoutRepairs.length === 0 ? (
                <p className="py-4 text-sm text-gray-500">None</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {summary.pagesWithoutRepairs.map((row) => (
                    <li key={row.nodeTypeId}>
                      <button
                        type="button"
                        onClick={() => showFilter({ gap: 'no-repairs', nodeTypeId: row.nodeTypeId })}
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
        <div id="coverage-devices" className="flex flex-wrap gap-3 mb-4">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search devices…"
            aria-label="Search devices"
            className={`${selectClass} flex-1 min-w-48`}
          />
          <select aria-label="Brand" value={rootId} onChange={(e) => setRootId(e.target.value)} className={selectClass}>
            <option value="">All brands</option>
            {summary?.roots.map((root) => (
              <option key={root.id} value={root.id}>
                {root.name}
              </option>
            ))}
          </select>
          <select aria-label="Gap" value={gap} onChange={(e) => setGap(e.target.value as Gap)} className={selectClass}>
            <option value="">All devices</option>
            <option value="no-repairs">No repairs</option>
            <option value="missing-type">Missing a repair type</option>
          </select>
          <select
            aria-label="Repair type"
            value={serviceTemplateId}
            onChange={(e) => setServiceTemplateId(e.target.value)}
            className={selectClass}
            disabled={gap === 'no-repairs'}
          >
            <option value="">{gap === 'missing-type' ? 'Any repair type' : 'All repair types'}</option>
            {summary?.serviceTemplates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
          <select aria-label="Has a page of type" value={nodeTypeId} onChange={(e) => setNodeTypeId(e.target.value)} className={selectClass}>
            <option value="">With or without pages</option>
            {summary?.pagesWithoutRepairs.map((row) => (
              <option key={row.nodeTypeId} value={row.nodeTypeId}>
                Has a {row.label} page
              </option>
            ))}
          </select>
        </div>

        <CoverageDeviceTable
          devices={devices}
          serviceTemplates={summary?.serviceTemplates ?? []}
          isLoading={devicesLoading}
        />
        {pageMeta && <Pagination meta={pageMeta} onPageChange={setPage} disabled={devicesLoading} />}
      </Card>
    </div>
  );
}

function Stat({ label, value, detail, onClick }: { label: string; value: number; detail?: string; onClick?: () => void }) {
  const body = (
    <>
      <p className="text-sm font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">
        {value.toLocaleString()}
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
