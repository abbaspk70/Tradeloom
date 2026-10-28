'use client';

import { Card, Button } from '@/components/ui';
import type { IntegrationLog } from '@/types';

interface IntegrationLogListProps {
  logs: IntegrationLog[];
  isLoading: boolean;
  onLoadMore?: () => void;
  hasMore?: boolean;
}

const levelStyles: Record<string, { bg: string; icon: string }> = {
  info: { bg: 'bg-blue-50 border-blue-200 text-blue-800', icon: 'ℹ️' },
  warning: { bg: 'bg-yellow-50 border-yellow-200 text-yellow-800', icon: '⚠️' },
  error: { bg: 'bg-red-50 border-red-200 text-red-800', icon: '❌' },
};

function formatDate(dateString: string | undefined): string {
  if (!dateString) return '-';
  return new Date(dateString).toLocaleString();
}

export function IntegrationLogList({ logs, isLoading, onLoadMore, hasMore }: IntegrationLogListProps) {
  if (isLoading && logs.length === 0) {
    return (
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
    );
  }

  if (logs.length === 0) {
    return (
      <Card className="text-center py-12">
        <div className="text-gray-500">
          <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <p className="mt-4 text-sm font-medium">No logs yet</p>
          <p className="mt-1 text-sm text-gray-400">Integration activity logs will appear here</p>
        </div>
      </Card>
    );
  }

  return (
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
                <span className="flex-shrink-0">{style.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium uppercase">{log.provider}</span>
                    {log.resourceType && (
                      <span className="text-xs opacity-75">
                        {log.resourceType}
                        {log.resourceId && ` #${log.resourceId.slice(0, 8)}`}
                      </span>
                    )}
                    <span className="text-xs opacity-60 ml-auto">
                      {formatDate(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-sm mt-1">{log.message}</p>
                  {log.payload && Object.keys(log.payload).length > 0 && (
                    <details className="mt-2">
                      <summary className="text-xs cursor-pointer opacity-60 hover:opacity-100">
                        View details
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

      {hasMore && onLoadMore && (
        <div className="mt-4 text-center">
          <Button variant="secondary" onClick={onLoadMore} isLoading={isLoading}>
            Load More
          </Button>
        </div>
      )}
    </Card>
  );
}

