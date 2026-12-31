'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import { useRuleWords } from './collection-rule-options';
import { useAuth } from '@/contexts/AuthContext';
import {
  ApiError,
  collectionRuleSetTemplateApi,
  CollectionRuleSetTemplateResponse,
  CreateCollectionRuleSetTemplateDto,
  UpdateCollectionRuleSetTemplateDto,
} from '@/lib/api';
import { Button, Card } from '@/components/legacy';
import { CollectionRuleTemplateForm } from './CollectionRuleTemplateForm';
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

interface CollectionRuleTemplateListProps {
  provider?: IntegrationProvider;
}

export function CollectionRuleTemplateList({ provider = 'shopify' }: CollectionRuleTemplateListProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationStore.ruleTemplates');
  const tRules = useTranslations('integrationStore.rules');
  const labels = useIntegrationLabels();
  const words = useRuleWords();
  const [templates, setTemplates] = useState<CollectionRuleSetTemplateResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // A failed delete; a failed save is shown in the form
  const [actionError, setActionError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CollectionRuleSetTemplateResponse | null>(null);

  // Sets state only when the answer arrives
  const requestTemplates = useCallback(
    (token: string) =>
      collectionRuleSetTemplateApi.getAll(token, provider)
        .then((rows) => {
          setTemplates(rows);
          setError(null);
        })
        .catch((err: unknown) => {
          setError(t('loadFailed'));
          console.error(err);
        })
        .finally(() => setIsLoading(false)),
    [provider, t],
  );

  const fetchTemplates = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setIsLoading(true);
    await requestTemplates(token);
  }, [getToken, requestTemplates]);

  useEffect(() => {
    const token = getToken();
    if (token) requestTemplates(token);
  }, [getToken, requestTemplates]);

  const handleDelete = async (id: string, type: string) => {
    if (!confirm(t('confirmDelete', { type }))) return;
    
    const token = getToken();
    if (!token) return;

    setActionError(null);
    try {
      await collectionRuleSetTemplateApi.delete(token, id);
      await fetchTemplates();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : tRules('deleteFailed'));
    }
  };

  const handleEdit = (template: CollectionRuleSetTemplateResponse) => {
    setEditingTemplate(template);
    setIsModalOpen(true);
  };

  const handleCreate = () => {
    setEditingTemplate(null);
    setIsModalOpen(true);
  };

  const handleSave = async (dto: CreateCollectionRuleSetTemplateDto | UpdateCollectionRuleSetTemplateDto) => {
    const token = getToken();
    if (!token) return;

    // A failure goes back to the form, which shows it; the form closes itself when done
    if (editingTemplate) {
      await collectionRuleSetTemplateApi.update(token, editingTemplate.id, dto as UpdateCollectionRuleSetTemplateDto);
    } else {
      await collectionRuleSetTemplateApi.create(token, dto as CreateCollectionRuleSetTemplateDto);
    }
    // Reloaded without the loading state, which would unmount the open form
    await requestTemplates(token);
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

      {templates.length === 0 ? (
        <Card className="p-6 text-center text-gray-500">
          {t('none')}
        </Card>
      ) : (
        <div className="space-y-3">
          {templates.map((template) => (
            <Card key={template.id} className="p-4">
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-900">
                      {labels.resourceType(template.resourceType)} / {template.resourceTypeKey}
                    </span>
                    <span className={`px-2 py-0.5 text-xs rounded-full ${
                      template.isActive 
                        ? 'bg-green-100 text-green-800' 
                        : 'bg-gray-100 text-gray-600'
                    }`}>
                      {template.isActive ? tRules('active') : tRules('inactive')}
                    </span>
                  </div>
                  <div className="mt-1 text-sm text-gray-600">
                    {tRules('matches', { policy: words.policy(template.matchPolicy) })}
                    {' • '}
                    {tRules('ruleCount', { count: template.rules.length })}
                  </div>
                  <div className="mt-2 text-xs text-gray-500 font-mono bg-gray-50 p-2 rounded overflow-x-auto">
                    {JSON.stringify(template.rules, null, 2).substring(0, 200)}
                    {JSON.stringify(template.rules).length > 200 && '...'}
                  </div>
                </div>
                <div className="flex gap-2 ml-4">
                  <button
                    type="button"
                    onClick={() => handleEdit(template)}
                    className="p-1 text-gray-500 hover:text-blue-600"
                    title={tRules('edit')}
                    aria-label={tRules('edit')}
                  >
                    <EditIcon />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(template.id, `${labels.resourceType(template.resourceType)} / ${template.resourceTypeKey}`)}
                    className="p-1 text-gray-500 hover:text-red-600"
                    title={tRules('delete')}
                    aria-label={tRules('delete')}
                  >
                    <TrashIcon />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <CollectionRuleTemplateForm
        // A fresh form per open: its state starts from the template being edited
        key={isModalOpen ? (editingTemplate?.id ?? 'new') : 'closed'}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingTemplate(null);
        }}
        onSave={handleSave}
        template={editingTemplate}
        provider={provider}
      />
    </div>
  );
}

