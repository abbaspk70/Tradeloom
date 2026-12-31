'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { Modal, Button } from '@/components/legacy';
import { useAuth } from '@/contexts/AuthContext';
import {
  providerMetadataApi,
  ProviderMetadataResponse,
  CredentialFieldResponse,
} from '@/lib/api';
import type {
  ExternalConnection,
  CreateExternalConnectionData,
  UpdateExternalConnectionData,
  IntegrationProvider,
} from '@/types';

interface ConnectionFormProps {
  connection?: ExternalConnection | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateExternalConnectionData | UpdateExternalConnectionData) => Promise<void>;
}

export function ConnectionForm({ connection, isOpen, onClose, onSubmit }: ConnectionFormProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrations.connectionForm');
  const tCredentials = useTranslations('integrations.credentials');
  // The platform's own field texts, in the reader's language where the messages have them
  const credentialText = (field: CredentialFieldResponse, part: 'label' | 'description', fallback?: string) => {
    const key = `${formData.provider}.${field.key}.${part}`;
    return tCredentials.has(key as never) ? tCredentials(key as never) : fallback;
  };
  const [isLoading, setIsLoading] = useState(false);
  // Provider whose credential schema has answered (loading until it matches)
  const [schemaLoadedFor, setSchemaLoadedFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Provider list from API
  const [providers, setProviders] = useState<ProviderMetadataResponse[]>([]);
  // Credential schema for selected provider
  const [credentialFields, setCredentialFields] = useState<CredentialFieldResponse[]>([]);

  const [formData, setFormData] = useState<{
    provider: IntegrationProvider;
    name: string;
    credentials: Record<string, string>;
    isActive: boolean;
  }>({
    provider: connection?.provider || 'shopify',
    name: connection?.name || '',
    credentials: {},
    isActive: connection?.isActive ?? true,
  });

  // Fetch providers on mount
  useEffect(() => {
    const fetchProviders = async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const data = await providerMetadataApi.getAllProviders(token);
        setProviders(data);
      } catch (err) {
        console.error('Failed to fetch providers:', err);
      }
    };
    if (isOpen) {
      fetchProviders();
    }
  }, [isOpen, getToken]);

  const schemaProvider = isOpen && formData.provider ? formData.provider : null;
  const isLoadingSchema = schemaProvider !== null && schemaLoadedFor !== schemaProvider;

  // Fetch the credential schema when the provider changes
  useEffect(() => {
    if (!schemaProvider) return;
    let cancelled = false;
    Promise.resolve(getToken())
      .then((token) => (token ? providerMetadataApi.getCredentialSchema(token, schemaProvider) : null))
      .then((schema) => {
        if (cancelled || !schema?.fields) return;
        setCredentialFields(schema.fields);
        // Initialize credentials with empty values for all fields
        const initialCredentials: Record<string, string> = {};
        schema.fields.forEach((field) => {
          initialCredentials[field.key] = '';
        });
        setFormData((prev) => ({ ...prev, credentials: initialCredentials }));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('Failed to fetch credential schema:', err);
        setCredentialFields([]);
      })
      .finally(() => {
        if (!cancelled) setSchemaLoadedFor(schemaProvider);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, schemaProvider]);

  const handleProviderChange = (provider: IntegrationProvider) => {
    setFormData((prev) => ({
      ...prev,
      provider,
      credentials: {},
    }));
  };

  const handleCredentialChange = (key: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      credentials: {
        ...prev.credentials,
        [key]: value,
      },
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      if (connection) {
        // Update - only send changed fields
        const updateData: UpdateExternalConnectionData = {
          name: formData.name || undefined,
          isActive: formData.isActive,
        };
        // Only include credentials if any field has a value
        const hasCredentials = Object.values(formData.credentials).some((v) => v);
        if (hasCredentials) {
          updateData.credentials = formData.credentials;
        }
        await onSubmit(updateData);
      } else {
        // Create
        await onSubmit({
          provider: formData.provider,
          name: formData.name || undefined,
          credentials: formData.credentials,
          isActive: formData.isActive,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setIsLoading(false);
    }
  };

  const getInputType = (fieldType: string): string => {
    switch (fieldType) {
      case 'password':
        return 'password';
      case 'url':
        return 'url';
      default:
        return 'text';
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={connection ? t('edit') : t('add')}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="bg-red-50 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
        )}

        <div>
          <label htmlFor="connection-form-provider" className="block text-sm font-medium text-gray-700 mb-1">{t('provider')}</label>
          <select id="connection-form-provider"
            value={formData.provider}
            onChange={(e) => handleProviderChange(e.target.value as IntegrationProvider)}
            disabled={!!connection}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm disabled:bg-gray-100"
          >
            {providers.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="connection-form-connection-name" className="block text-sm font-medium text-gray-700 mb-1">{t('name')}</label>
          <input id="connection-form-connection-name"
            type="text"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder={t('namePlaceholder')}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>

        {/* Dynamic Credential Fields */}
        {isLoadingSchema ? (
          <div className="flex justify-center py-4">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
          </div>
        ) : (
          credentialFields.map((field) => (
            <div key={field.key}>
              <label htmlFor={`connection-credential-${field.key}`} className="block text-sm font-medium text-gray-700 mb-1">
                {credentialText(field, 'label', field.label)}
                {field.required && !connection && <span className="text-red-500 ml-1">*</span>}
              </label>
              <input
                id={`connection-credential-${field.key}`}
                type={getInputType(field.type)}
                value={formData.credentials[field.key] || ''}
                onChange={(e) => handleCredentialChange(field.key, e.target.value)}
                placeholder={connection ? t('keepCurrent') : field.placeholder}
                required={field.required && !connection}
                className="block w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
              />
              {field.description && (
                <p className="mt-1 text-xs text-gray-500">{credentialText(field, 'description', field.description)}</p>
              )}
            </div>
          ))
        )}

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="isActive"
            checked={formData.isActive}
            onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
            className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
          />
          <label htmlFor="isActive" className="text-sm text-gray-700">{t('active')}</label>
        </div>

        <div className="flex justify-end gap-3 pt-4">
          <Button variant="secondary" onClick={onClose} type="button">{t('cancel')}</Button>
          <Button type="submit" isLoading={isLoading}>
            {connection ? t('save') : t('create')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

