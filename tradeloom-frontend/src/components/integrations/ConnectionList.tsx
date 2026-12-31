'use client';

import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { Card, Button } from '@/components/legacy';
import type { ExternalConnection } from '@/types';

interface ConnectionListProps {
  connections: ExternalConnection[];
  isLoading: boolean;
  onEdit: (connection: ExternalConnection) => void;
  onDelete: (id: string) => void;
}

// Platform names are brand names, the same in every language
const providerLogos: Record<string, { bg: string; label: string | null }> = {
  shopify: { bg: 'bg-green-100 text-green-700', label: 'Shopify' },
  woocommerce: { bg: 'bg-purple-100 text-purple-700', label: 'WooCommerce' },
  magento: { bg: 'bg-orange-100 text-orange-700', label: 'Magento' },
  bigcommerce: { bg: 'bg-blue-100 text-blue-700', label: 'BigCommerce' },
  custom: { bg: 'bg-gray-100 text-gray-700', label: null },
};

export function ConnectionList({ connections, isLoading, onEdit, onDelete }: ConnectionListProps) {
  const t = useTranslations('integrations');
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <Card key={i} className="animate-pulse">
            <div className="h-4 bg-gray-200 rounded w-3/4 mb-3"></div>
            <div className="h-3 bg-gray-200 rounded w-1/2"></div>
          </Card>
        ))}
      </div>
    );
  }

  if (connections.length === 0) {
    return (
      <Card className="text-center py-12">
        <div className="text-gray-500">
          <svg className="mx-auto h-12 w-12 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
          <p className="mt-4 text-sm font-medium">{t('connections.none')}</p>
          <p className="mt-1 text-sm text-gray-500">{t('connections.noneHint')}</p>
        </div>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {connections.map((connection) => {
        const logo = providerLogos[connection.provider] || providerLogos.custom;
        const provider = { bg: logo.bg, label: logo.label ?? t('connections.custom') };
        return (
          <Card key={connection.id} className="relative">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <span className={`inline-flex items-center justify-center w-10 h-10 rounded-lg text-sm font-semibold ${provider.bg}`}>
                  {provider.label.charAt(0)}
                </span>
                <div>
                  <h3 className="font-medium text-gray-900">
                    {connection.name || provider.label}
                  </h3>
                  <p className="text-sm text-gray-500">{provider.label}</p>
                </div>
              </div>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                connection.isActive
                  ? 'bg-green-100 text-green-800'
                  : 'bg-gray-100 text-gray-800'
              }`}>
                {connection.isActive ? t('active') : t('inactive')}
              </span>
            </div>

            <div className="mt-4 pt-4 border-t border-gray-100 flex justify-end gap-2">
              {connection.provider === 'shopify' && (
                <Link href={`/integrations/shopify/${connection.id}`}>
                  <Button variant="secondary" size="sm">
                    {t('connections.configure')}
                  </Button>
                </Link>
              )}
              <Button variant="secondary" size="sm" onClick={() => onEdit(connection)}>
                {t('connections.edit')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                onClick={() => {
                  if (confirm(t('connections.confirmDelete', { name: connection.name || provider.label }))) {
                    onDelete(connection.id);
                  }
                }}
              >
                {t('connections.delete')}
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

