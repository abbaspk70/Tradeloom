'use client';

import { useEffect, useState } from 'react';
import { SYNC_JOB_STATUSES } from '@tradeloom/contracts';
import { Card, Pagination } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, syncJobApi } from '@/lib/api';
import type { PageMeta, SyncJob, SyncJobStatus } from '@/types';

interface SyncJobListProps {
  onError: (message: string) => void;
}

interface JobPage {
  key: string;
  jobs: SyncJob[];
  meta: PageMeta | null;
}

const statusColors: Record<SyncJob['status'], string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  processing: 'bg-blue-100 text-blue-800',
  completed: 'bg-green-100 text-green-800',
  failed: 'bg-red-100 text-red-800',
};

function formatDate(dateString: string | null): string {
  if (!dateString) return '-';
  return new Date(dateString).toLocaleString();
}


export function SyncJobList({ onError }: SyncJobListProps) {
  const { getToken } = useAuth();
  const [status, setStatus] = useState<SyncJobStatus | ''>('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<JobPage | null>(null);
  const key = JSON.stringify({ status, page });

  // Fetched in the effect with a cancel flag so a slow old page cannot overwrite a newer one
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    syncJobApi
      .getPage(token, { page, status: status || undefined })
      .then((response) => {
        if (!cancelled) setResult({ key, jobs: response.data, meta: response.meta });
      })
      .catch((err) => {
        if (cancelled) return;
        setResult({ key, jobs: [], meta: null });
        onError(err instanceof ApiError ? err.message : 'Failed to load sync jobs');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError, status, page, key]);

  const isLoading = result?.key !== key;
  const jobs = result?.jobs ?? [];

  const filters = (
    <div className="mb-4 flex items-center gap-4">
      <div>
        <label htmlFor="sync-job-list-status" className="block text-xs font-medium text-gray-700 mb-1">Status</label>
        <select id="sync-job-list-status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as SyncJobStatus | '');
            setPage(1);
          }}
          className="text-sm border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500"
        >
          <option value="">All Statuses</option>
          {SYNC_JOB_STATUSES.map((value) => (
            <option key={value} value={value} className="capitalize">{value}</option>
          ))}
        </select>
      </div>
    </div>
  );

  if (isLoading && jobs.length === 0) {
    return (
      <div>
        {filters}
        <Card>
          <div className="animate-pulse space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="h-4 bg-gray-200 rounded w-24"></div>
                <div className="h-4 bg-gray-200 rounded w-32"></div>
                <div className="h-4 bg-gray-200 rounded w-20"></div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (jobs.length === 0) {
    return (
      <div>
        {filters}
        <Card className="text-center py-12">
        <div className="text-gray-500">
          <svg className="mx-auto h-12 w-12 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          <p className="mt-4 text-sm font-medium">No sync jobs</p>
          <p className="mt-1 text-sm text-gray-500">
            {status ? `No ${status} sync jobs` : 'Sync jobs will appear here when you start syncing data'}
          </p>
        </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
    {filters}
    <Card padding="none">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Provider</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Resource</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Target</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Action</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Created</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Updated</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {jobs.map((job) => (
              <tr key={job.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 capitalize">
                  {job.provider}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                  <span className="capitalize">{job.resourceType}</span>{' '}
                  <span className="font-mono text-xs text-gray-500" title={job.resourceId}>
                    {job.resourceId.slice(0, 8)}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                  {job.targetType}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 capitalize">
                  {job.action}
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusColors[job.status] || 'bg-gray-100 text-gray-800'}`}>
                    {job.status}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {formatDate(job.createdAt)}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                  {formatDate(job.updatedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
    {result?.meta && <Pagination meta={result.meta} onPageChange={setPage} disabled={isLoading} />}
    </div>
  );
}

