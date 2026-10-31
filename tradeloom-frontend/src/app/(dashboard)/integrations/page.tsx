'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  externalConnectionApi,
  mappingSetApi,
  fieldMappingApi,
  ApiError,
} from '@/lib/api';
import { PageHeader, Button } from '@/components/ui';
import {
  ConnectionList,
  ConnectionForm,
  SyncJobList,
  MappingSetList,
  MappingSetForm,
  IntegrationLogList,
  QueueMonitor,
  ManualSync,
  ManualUnsync,
} from '@/components/integrations';
import type {
  ExternalConnection,
  MappingSet,
  FieldMapping,
  CreateExternalConnectionData,
  UpdateExternalConnectionData,
  CreateMappingSetData,
  CreateFieldMappingData,
  UpdateFieldMappingData,
} from '@/types';

// Icons
const ConnectionIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
  </svg>
);

const SyncIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
  </svg>
);

const MappingIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7m0 10a2 2 0 002 2h2a2 2 0 002-2V7a2 2 0 00-2-2h-2a2 2 0 00-2 2" />
  </svg>
);

const LogIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
);

const QueueIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
  </svg>
);

const PlusIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
  </svg>
);

const ManualSyncIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h.01M12 12h.01M19 12h.01M6 12a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0zm7 0a1 1 0 11-2 0 1 1 0 012 0z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14" />
  </svg>
);

const ManualUnsyncIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
  </svg>
);

type TabId = 'connections' | 'sync-jobs' | 'mappings' | 'logs' | 'queues' | 'manual-sync' | 'manual-unsync';

const tabs = [
  { id: 'connections' as TabId, name: 'Connections', icon: ConnectionIcon },
  { id: 'sync-jobs' as TabId, name: 'Sync Jobs', icon: SyncIcon },
  { id: 'mappings' as TabId, name: 'Field Mappings', icon: MappingIcon },
  { id: 'logs' as TabId, name: 'Logs', icon: LogIcon },
  { id: 'queues' as TabId, name: 'Queue Monitor', icon: QueueIcon },
  { id: 'manual-sync' as TabId, name: 'Manual Sync', icon: ManualSyncIcon },
  { id: 'manual-unsync' as TabId, name: 'Manual Unsync', icon: ManualUnsyncIcon },
];

export default function IntegrationsPage() {
  const { getToken } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>('connections');
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Data states
  const [connections, setConnections] = useState<ExternalConnection[]>([]);
  const [mappingSets, setMappingSets] = useState<MappingSet[]>([]);

  // Modal states
  const [isConnectionModalOpen, setIsConnectionModalOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<ExternalConnection | null>(null);
  const [isMappingModalOpen, setIsMappingModalOpen] = useState(false);
  const [editingMappingSet, setEditingMappingSet] = useState<MappingSet | null>(null);

  // Bumped after every change; the effect below loads for the newest count
  const [reloadCount, setReloadCount] = useState(0);
  const [loadedCount, setLoadedCount] = useState<number | null>(null);
  const isLoading = loadedCount !== reloadCount;

  const reload = useCallback(() => {
    setError(null);
    setReloadCount((count) => count + 1);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    // A response for an older reload is ignored
    let cancelled = false;
    Promise.all([externalConnectionApi.getAll(token), mappingSetApi.getAll(token)])
      .then(([connectionsData, setsData]) => {
        if (cancelled) return;
        setConnections(connectionsData);
        setMappingSets(setsData);
        setLoadedCount(reloadCount);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : 'Failed to load integration data');
        setLoadedCount(reloadCount);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, reloadCount]);

  // Connection handlers
  const handleCreateConnection = async (data: CreateExternalConnectionData | UpdateExternalConnectionData) => {
    const token = getToken();
    if (!token) return;

    if (editingConnection) {
      await externalConnectionApi.update(token, editingConnection.id, data as UpdateExternalConnectionData);
      setSuccessMessage('Connection updated successfully');
    } else {
      await externalConnectionApi.create(token, data as CreateExternalConnectionData);
      setSuccessMessage('Connection created successfully');
    }

    reload();
    setEditingConnection(null);
  };

  const handleDeleteConnection = async (id: string) => {
    const token = getToken();
    if (!token) return;

    try {
      await externalConnectionApi.delete(token, id);
      setSuccessMessage('Connection deleted successfully');
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete connection');
    }
  };

  const handleDeleteMappingSet = async (id: string) => {
    const token = getToken();
    if (!token) return;

    try {
      await mappingSetApi.delete(token, id);
      setSuccessMessage('Mapping set deleted');
      reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete mapping set');
    }
  };

  // Mapping set handlers
  const handleCreateMappingSet = async (data: CreateMappingSetData): Promise<MappingSet> => {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const newSet = await mappingSetApi.create(token, data);
    setSuccessMessage('Mapping set created successfully');
    reload();
    return newSet;
  };

  const handleUpdateMappingSet = async (id: string, data: { isActive?: boolean; nodeTypeFilter?: string[] }): Promise<void> => {
    const token = getToken();
    if (!token) return;

    await mappingSetApi.update(token, id, data);
    reload();
  };

  const handleCreateFieldMapping = async (
    mappingSetId: string,
    data: Omit<CreateFieldMappingData, 'mappingSetId'>
  ): Promise<FieldMapping> => {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const newMapping = await fieldMappingApi.create(token, mappingSetId, data);
    return newMapping;
  };

  const handleUpdateFieldMapping = async (
    mappingSetId: string,
    id: string,
    data: UpdateFieldMappingData
  ): Promise<FieldMapping> => {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');

    const updated = await fieldMappingApi.update(token, mappingSetId, id, data);
    return updated;
  };

  const handleDeleteFieldMapping = async (mappingSetId: string, id: string): Promise<void> => {
    const token = getToken();
    if (!token) return;

    await fieldMappingApi.delete(token, mappingSetId, id);
  };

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations"
        description="Manage external platform connections and data synchronization"
        actions={
          <>
            {activeTab === 'connections' && (
              <Button onClick={() => { setEditingConnection(null); setIsConnectionModalOpen(true); }}>
                <PlusIcon />
                <span className="ml-2">Add Connection</span>
              </Button>
            )}
            {activeTab === 'mappings' && (
              <Button onClick={() => { setEditingMappingSet(null); setIsMappingModalOpen(true); }}>
                <PlusIcon />
                <span className="ml-2">Add Mapping Set</span>
              </Button>
            )}
          </>
        }
      />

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
        {activeTab === 'connections' && (
          <ConnectionList
            connections={connections}
            isLoading={isLoading}
            onEdit={(conn) => { setEditingConnection(conn); setIsConnectionModalOpen(true); }}
            onDelete={handleDeleteConnection}
          />
        )}

        {activeTab === 'sync-jobs' && (
          <SyncJobList onError={setError} />
        )}

        {activeTab === 'mappings' && (
          <MappingSetList
            mappingSets={mappingSets}
            isLoading={isLoading}
            onEdit={(set) => { setEditingMappingSet(set); setIsMappingModalOpen(true); }}
            onDelete={handleDeleteMappingSet}
          />
        )}

        {activeTab === 'logs' && (
          <IntegrationLogList onError={setError} />
        )}

        {activeTab === 'queues' && (
          <QueueMonitor onError={(err) => setError(err)} />
        )}

        {activeTab === 'manual-sync' && (
          <ManualSync
            onError={(err) => setError(err)}
            onSuccess={(msg) => setSuccessMessage(msg)}
          />
        )}

        {activeTab === 'manual-unsync' && (
          <ManualUnsync
            onError={(err) => setError(err)}
            onSuccess={(msg) => setSuccessMessage(msg)}
          />
        )}
      </div>

      {/* Connection Modal */}
      <ConnectionForm
        connection={editingConnection}
        isOpen={isConnectionModalOpen}
        onClose={() => { setIsConnectionModalOpen(false); setEditingConnection(null); }}
        onSubmit={handleCreateConnection}
      />

      {/* Mapping Set Modal */}
      <MappingSetForm
        // A new key on every open starts the form from the mapping set
        key={isMappingModalOpen ? (editingMappingSet?.id ?? 'new') : 'closed'}
        mappingSet={editingMappingSet}
        isOpen={isMappingModalOpen}
        onClose={() => { setIsMappingModalOpen(false); setEditingMappingSet(null); reload(); }}
        onCreateSet={handleCreateMappingSet}
        onUpdateSet={handleUpdateMappingSet}
        onCreateFieldMapping={handleCreateFieldMapping}
        onUpdateFieldMapping={handleUpdateFieldMapping}
        onDeleteFieldMapping={handleDeleteFieldMapping}
        connections={connections}
      />
    </div>
  );
}

