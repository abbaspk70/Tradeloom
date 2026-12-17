'use client';

import { useState, useEffect } from 'react';
import { UnusedImageFiles } from '@/components/integrations/UnusedImageFiles';
import { TemplateCheck } from '@/components/integrations/TemplateCheck';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { externalConnectionApi, manualSyncApi, ApiError } from '@/lib/api';
import { PageHeader, Card, Button } from '@/components/ui';
import { SalesChannelConfig } from '@/components/integrations/SalesChannelConfig';
import { SyncedCollectionList } from '@/components/integrations/SyncedCollectionList';
import { SyncTargetConfigList } from '@/components/integrations/SyncTargetConfigList';
import { CollectionRules } from '@/components/integrations/CollectionRules';
import { MenuSync } from '@/components/integrations/MenuSync';
import type { ExternalConnection } from '@/types';

// Icons
const BackIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
  </svg>
);

const SalesChannelIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
  </svg>
);

const CollectionIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
  </svg>
);

const TargetConfigIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

const CollectionRulesIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
  </svg>
);

const FilesIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);

const MenuIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
  </svg>
);

type TabId = 'sales-channels' | 'collections' | 'target-configs' | 'collection-rules' | 'menu-sync' | 'unused-files';

const tabs = [
  { id: 'sales-channels' as TabId, name: 'Sales Channels', icon: SalesChannelIcon },
  { id: 'collections' as TabId, name: 'Synced Collections', icon: CollectionIcon },
  { id: 'target-configs' as TabId, name: 'Target Configs', icon: TargetConfigIcon },
  { id: 'collection-rules' as TabId, name: 'Collection Rules', icon: CollectionRulesIcon },
  { id: 'menu-sync' as TabId, name: 'Menu Sync', icon: MenuIcon },
  { id: 'unused-files' as TabId, name: 'Unused Files', icon: FilesIcon },
];

export default function ShopifyConnectionPage() {
  const params = useParams();
  const { getToken } = useAuth();
  const connectionId = params.connectionId as string;

  const [connection, setConnection] = useState<ExternalConnection | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('sales-channels');
  const [isRetryingRelationships, setIsRetryingRelationships] = useState(false);
  const [isForceRebuilding, setIsForceRebuilding] = useState(false);

  // State is set only when the answer arrives (isLoading starts true)
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    externalConnectionApi
      .getOne(token, connectionId)
      .then((data) => {
        if (cancelled) return;
        // Verify this is a Shopify connection
        if (data.provider !== 'shopify') {
          setError('This page is only for Shopify connections');
          return;
        }
        setConnection(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Failed to load connection');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, connectionId]);

  // Clear messages after 5 seconds
  useEffect(() => {
    if (successMessage || error) {
      const timer = setTimeout(() => {
        setSuccessMessage(null);
        setError(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [successMessage, error]);

  const handleRetryRelationships = async () => {
    const token = getToken();
    if (!token) return;

    setIsRetryingRelationships(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await manualSyncApi.retryRelationships(token, 'shopify');

      if (result.total === 0) {
        setSuccessMessage('No pending relationships to retry');
      } else if (result.failed > 0) {
        setError(`Retry completed: ${result.succeeded} succeeded, ${result.stillPending} still pending, ${result.failed} failed`);
      } else if (result.stillPending > 0) {
        setSuccessMessage(`Retry completed: ${result.succeeded} succeeded, ${result.stillPending} still pending (may need dependencies synced first)`);
      } else {
        setSuccessMessage(`Successfully rebuilt ${result.succeeded} relationship(s)`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to retry relationships');
      }
    } finally {
      setIsRetryingRelationships(false);
    }
  };

  const handleForceRebuildRelationships = async () => {
    const token = getToken();
    if (!token) return;

    setIsForceRebuilding(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await manualSyncApi.forceRebuildRelationships(token, 'shopify');

      if (result.total === 0) {
        setSuccessMessage('No synced resources found to rebuild relationships');
      } else if (result.failed > 0) {
        setError(`Force rebuild completed: ${result.succeeded} succeeded, ${result.stillPending} still pending, ${result.failed} failed, ${result.skipped} skipped`);
      } else if (result.stillPending > 0) {
        setSuccessMessage(`Force rebuild completed: ${result.succeeded} succeeded, ${result.stillPending} still pending (may need dependencies synced first), ${result.skipped} skipped`);
      } else {
        setSuccessMessage(`Successfully force rebuilt ${result.succeeded} relationship(s)${result.skipped > 0 ? `, ${result.skipped} skipped` : ''}`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to force rebuild relationships');
      }
    } finally {
      setIsForceRebuilding(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="animate-pulse">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-4"></div>
          <div className="h-4 bg-gray-200 rounded w-1/2"></div>
        </div>
      </div>
    );
  }

  if (!connection) {
    return (
      <div className="space-y-6">
        <Card className="text-center py-12">
          <p className="text-red-600">{error || 'Connection not found'}</p>
          <Link href="/integrations" className="text-blue-600 hover:underline mt-4 inline-block">
            Back to Integrations
          </Link>
        </Card>
      </div>
    );
  }

  const shopDomain = (connection.credentials as { shop_domain?: string })?.shop_domain || 'Unknown store';

  return (
    <div className="space-y-6">
      <PageHeader
        title={connection.name || 'Shopify Connection'}
        description={`Configure Shopify settings for ${shopDomain}`}
        actions={
          <Link href="/integrations">
            <Button variant="secondary">
              <BackIcon />
              <span className="ml-2">Back to Integrations</span>
            </Button>
          </Link>
        }
      />

      {/* Connection Overview Card */}
      <Card>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center justify-center w-12 h-12 rounded-lg text-lg font-semibold bg-green-100 text-green-700">
              S
            </span>
            <div>
              <h3 className="text-lg font-medium text-gray-900">{connection.name || 'Shopify'}</h3>
              <p className="text-sm text-gray-500">{shopDomain}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRetryRelationships}
              disabled={isRetryingRelationships || isForceRebuilding}
            >
              {isRetryingRelationships ? 'Retrying...' : 'Retry Pending'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleForceRebuildRelationships}
              disabled={isForceRebuilding || isRetryingRelationships}
            >
              {isForceRebuilding ? 'Rebuilding...' : 'Force Rebuild All'}
            </Button>
            <span className={`inline-flex items-center px-3 py-1 rounded-full text-sm font-medium ${
              connection.isActive
                ? 'bg-green-100 text-green-800'
                : 'bg-gray-100 text-gray-800'
            }`}>
              {connection.isActive ? 'Active' : 'Inactive'}
            </span>
          </div>
        </div>
      </Card>

      {/* Messages */}
      {successMessage && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">
          {successMessage}
        </div>
      )}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex space-x-8">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-1 py-4 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <tab.icon />
              {tab.name}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'sales-channels' && (
          <SalesChannelConfig connectionId={connectionId} />
        )}

        {activeTab === 'collections' && (
          <SyncedCollectionList connectionId={connectionId} />
        )}

        {activeTab === 'target-configs' && (
          <div className="space-y-6">
            <SyncTargetConfigList
              provider="shopify"
              connectionId={connectionId}
              onError={(err) => setError(err)}
              onSuccess={(msg) => setSuccessMessage(msg)}
            />
            <TemplateCheck connectionId={connectionId} />
          </div>
        )}

        {activeTab === 'collection-rules' && (
          <CollectionRules provider="shopify" />
        )}

        {activeTab === 'menu-sync' && (
          <MenuSync />
        )}

        {activeTab === 'unused-files' && (
          <UnusedImageFiles connectionId={connectionId} />
        )}
      </div>
    </div>
  );
}
