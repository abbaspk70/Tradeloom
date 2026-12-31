'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useRuleWords } from './collection-rule-options';
import { useAuth } from '@/contexts/AuthContext';
import {
  ApiError,
  collectionRuleOverrideApi,
  CollectionRuleOverrideResponse,
  CreateCollectionRuleOverrideDto,
  UpdateCollectionRuleOverrideDto,
} from '@/lib/api';
import { Button, Card } from '@/components/legacy';
import { CollectionRuleOverrideForm } from './CollectionRuleOverrideForm';
import type { IntegrationProvider } from '@/types';

const PlusIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
  </svg>
);

const EditIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
  </svg>
);

const TrashIcon = () => (
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
  </svg>
);

interface CollectionRuleOverrideListProps {
  provider?: IntegrationProvider;
}

export function CollectionRuleOverrideList({ provider = 'shopify' }: CollectionRuleOverrideListProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationStore.ruleOverrides');
  const tRules = useTranslations('integrationStore.rules');
  const words = useRuleWords();
  const [overrides, setOverrides] = useState<CollectionRuleOverrideResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // A failed delete; a failed save is shown in the form
  const [actionError, setActionError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOverride, setEditingOverride] = useState<CollectionRuleOverrideResponse | null>(null);

  // Sets state only when the answer arrives
  const requestOverrides = useCallback(
    (token: string) =>
      // Each override carries the name of the node/entity/service behind its collection
      collectionRuleOverrideApi.getAll(token, provider)
        .then((rows) => {
          setOverrides(rows);
          setError(null);
        })
        .catch((err: unknown) => {
          setError(t('loadFailed'));
          console.error(err);
        })
        .finally(() => setIsLoading(false)),
    [provider, t],
  );

  const fetchOverrides = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setIsLoading(true);
    await requestOverrides(token);
  }, [getToken, requestOverrides]);

  useEffect(() => {
    const token = getToken();
    if (token) requestOverrides(token);
  }, [getToken, requestOverrides]);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(t('confirmDelete', { name }))) return;

    const token = getToken();
    if (!token) return;

    setActionError(null);
    try {
      await collectionRuleOverrideApi.delete(token, id);
      await fetchOverrides();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : tRules('deleteFailed'));
    }
  };

  const handleCreate = () => {
    setEditingOverride(null);
    setIsModalOpen(true);
  };

  const handleEdit = (override: CollectionRuleOverrideResponse) => {
    setEditingOverride(override);
    setIsModalOpen(true);
  };

  const handleSave = async (dto: CreateCollectionRuleOverrideDto | UpdateCollectionRuleOverrideDto) => {
    const token = getToken();
    if (!token) return;

    // A failure goes back to the form, which shows it; the form closes itself when done
    if (editingOverride) {
      await collectionRuleOverrideApi.update(token, editingOverride.id, dto as UpdateCollectionRuleOverrideDto);
    } else {
      await collectionRuleOverrideApi.create(token, dto as CreateCollectionRuleOverrideDto);
    }
    // Reloaded without the loading state, which would unmount the open form
    await requestOverrides(token);
  };

  if (isLoading) {
    return <div className="p-4 text-gray-500">{tRules('loading')}</div>;
  }

  if (error) {
    return <div className="p-4 text-red-600">{error}</div>;
  }

  return (
    <div className="space-y-4">
      {actionError && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {actionError}
        </p>
      )}
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-medium text-gray-900">{t('title')}</h2>
        <Button onClick={handleCreate} size="sm">
          <PlusIcon /> {t('add')}
        </Button>
      </div>

      <p className="text-sm text-gray-600">{t('intro')}</p>

      {overrides.length === 0 ? (
        <Card className="p-6 text-center text-gray-500">
          {t('none')}
        </Card>
      ) : (
        <div className="space-y-3">
          {overrides.map((override) => {
            const sr = override.syncResource;
            const name = override.resourceName || sr?.externalHandle || sr?.resourceId?.substring(0, 8) || override.syncResourceId.substring(0, 8);
            const handle = sr?.externalHandle ? `/${sr.externalHandle}` : '';
            const resourceLabel = name;

            return (
              <Card key={override.id} className="p-4">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-gray-900">{resourceLabel}</span>
                      {handle && (
                        <span className="text-xs text-gray-500 font-mono">{handle}</span>
                      )}
                      <span className={`px-2 py-0.5 text-xs rounded-full ${
                        override.isActive
                          ? 'bg-green-100 text-green-800'
                          : 'bg-gray-100 text-gray-600'
                      }`}>
                        {override.isActive ? tRules('active') : tRules('inactive')}
                      </span>
                    </div>
                    <div className="mt-1 text-sm text-gray-600">
                      {override.matchPolicy && (
                        <>{tRules('matches', { policy: words.policy(override.matchPolicy) })} • </>
                      )}
                      {tRules('ruleCount', { count: override.rules.length })}
                    </div>
                    <div className="mt-2 text-xs text-gray-500 font-mono bg-gray-50 p-2 rounded overflow-x-auto">
                      {JSON.stringify(override.rules, null, 2).substring(0, 200)}
                      {JSON.stringify(override.rules).length > 200 && '...'}
                    </div>
                  </div>
                  <div className="flex gap-2 ml-4">
                    <button
                      type="button"
                      onClick={() => handleEdit(override)}
                      className="p-1 text-gray-500 hover:text-blue-600"
                      title={tRules('edit')}
                      aria-label={tRules('edit')}
                    >
                      <EditIcon />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(override.id, resourceLabel)}
                      className="p-1 text-gray-500 hover:text-red-600"
                      title={tRules('delete')}
                      aria-label={tRules('delete')}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <CollectionRuleOverrideForm
        // A fresh form per open: its state starts from the override being edited
        key={isModalOpen ? (editingOverride?.id ?? 'new') : 'closed'}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingOverride(null);
        }}
        onSave={handleSave}
        override={editingOverride}
        provider={provider}
      />
    </div>
  );
}
