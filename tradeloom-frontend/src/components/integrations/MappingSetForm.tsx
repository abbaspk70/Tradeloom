'use client';

import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import { useState, useEffect } from 'react';
import { Modal, Button } from '@/components/legacy';
import { useAuth } from '@/contexts/AuthContext';
import { COLLECTION_SOURCE_TYPE, SyncableResourceTypeSchema } from '@tradeloom/contracts';
import {
  ApiError,
  providerMetadataApi,
  resourceTypeApi,
  nodeTypeApi,
  ProviderMetadataResponse,
  TargetTypeResponse,
  TargetSubtypeResponse,
  FieldDefinitionResponse,
  TransformerResponse,
  ResourceTypeResponse,
} from '@/lib/api';
import type {
  MappingSet,
  FieldMapping,
  CreateMappingSetData,
  CreateFieldMappingData,
  UpdateFieldMappingData,
  IntegrationProvider,
  ExternalConnection,
} from '@/types';
import { FieldMappingEditor } from './FieldMappingEditor';
import { MappingPreview } from './MappingPreview';
import type { LocalFieldMapping } from './FieldMappingRow';
import { NodeTypeFilterPicker } from './NodeTypeFilterPicker';

interface MappingSetFormProps {
  mappingSet: MappingSet | null;
  isOpen: boolean;
  onClose: () => void;
  onCreateSet: (data: CreateMappingSetData) => Promise<MappingSet>;
  onUpdateSet: (id: string, data: { isActive?: boolean; nodeTypeFilter?: string[] }) => Promise<void>;
  onCreateFieldMapping: (mappingSetId: string, data: Omit<CreateFieldMappingData, 'mappingSetId'>) => Promise<FieldMapping>;
  onUpdateFieldMapping: (mappingSetId: string, id: string, data: UpdateFieldMappingData) => Promise<FieldMapping>;
  onDeleteFieldMapping: (mappingSetId: string, id: string) => Promise<void>;
  /**
   * List of available external connections for selecting one for dynamic target types
   */
  connections?: ExternalConnection[];
}

/** A list loaded for one request (key); shown only while the form still asks for that key. */
interface Loaded<T> {
  key: string;
  items: T[];
}

type TargetFieldsRequest =
  | { kind: 'none' }
  | { kind: 'static'; provider: IntegrationProvider; targetType: string }
  | { kind: 'connection'; connectionId: string; targetType: string; subtype: string };

/** Where the target fields come from for the form's current choices. */
function targetFieldsRequest(
  provider: IntegrationProvider,
  targetType: string,
  targetSubtype: string,
  isDynamicTargetType: boolean,
  hasMetafields: boolean,
  connectionId: string,
): TargetFieldsRequest | null {
  if (!targetType) return null;
  if (isDynamicTargetType) {
    // A dynamic target type (e.g. metaobject types) needs a subtype selected
    if (!targetSubtype) return { kind: 'none' };
    // Dynamic fields for the subtype come from the store; without a connection, the static ones
    return connectionId
      ? { kind: 'connection', connectionId, targetType, subtype: targetSubtype }
      : { kind: 'static', provider, targetType };
  }
  // Base fields + metafield definitions (e.g. collection metafields); collections have no
  // subtypes, so 'default'. Without a connection, the static fields
  if (hasMetafields && connectionId) return { kind: 'connection', connectionId, targetType, subtype: 'default' };
  return { kind: 'static', provider, targetType };
}

export function MappingSetForm({
  mappingSet,
  isOpen,
  onClose,
  onCreateSet,
  onUpdateSet,
  onCreateFieldMapping,
  onUpdateFieldMapping,
  onDeleteFieldMapping,
  connections = [],
}: MappingSetFormProps) {
  const { getToken } = useAuth();

  // Metadata from API
  const [providers, setProviders] = useState<ProviderMetadataResponse[]>([]);
  const [resourceTypes, setResourceTypes] = useState<ResourceTypeResponse[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetTypeResponse[]>([]);
  const [transformers, setTransformers] = useState<TransformerResponse[]>([]);
  const [nodeTypes, setNodeTypes] = useState<Array<{ id: string; key: string; label: string }>>([]);
  // Lists that depend on the form's choices, with the request they answer
  const [loadedSourceFields, setLoadedSourceFields] = useState<Loaded<FieldDefinitionResponse> | null>(null);
  const [loadedSubtypes, setLoadedSubtypes] = useState<Loaded<TargetSubtypeResponse> | null>(null);
  const [loadedTargetFields, setLoadedTargetFields] = useState<Loaded<FieldDefinitionResponse> | null>(null);
  // The page remounts the form (key) on every open, so state starts from the props
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(isOpen);

  // Form state
  const [provider, setProvider] = useState<IntegrationProvider>(mappingSet?.provider ?? 'shopify');
  const [resourceType, setResourceType] = useState(mappingSet?.resourceType ?? 'entity');
  const [targetType, setTargetType] = useState(mappingSet?.targetType ?? '');
  const [targetSubtype, setTargetSubtype] = useState(mappingSet?.targetSubtype ?? '');
  const [selectedConnectionId, setSelectedConnectionId] = useState('');
  const [nodeTypeFilter, setNodeTypeFilter] = useState<string[]>(mappingSet?.nodeTypeFilter ?? []);
  const [isActive, setIsActive] = useState(mappingSet?.isActive ?? true);
  const t = useTranslations('integrationMappings.form');
  const labels = useIntegrationLabels();
  const [fieldMappings, setFieldMappings] = useState<LocalFieldMapping[]>(() =>
    (mappingSet?.fieldMappings ?? []).map((fm) => ({
      id: fm.id,
      internalField: fm.internalField,
      externalField: fm.externalField,
      transformer: fm.transformer,
      config: fm.config || undefined,
      enabled: fm.enabled,
    })),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A failed save: its text, and whether the set was created before a row failed (saving
  // again would create it twice, so the form then only closes)
  const [saveError, setSaveError] = useState<{ text: string; createdPartly: boolean } | null>(null);

  const isEditing = !!mappingSet;

  // Check if current target type is dynamic or has metafields
  const currentTargetTypeDef = targetTypes.find((tt) => tt.key === targetType);
  // Only nodes may sync to collections (the API rejects other pairs)
  const targetTypesFor = (source: string) =>
    targetTypes.filter((tt) => tt.key !== 'collection' || source === COLLECTION_SOURCE_TYPE);
  const isDynamicTargetType = currentTargetTypeDef?.isDynamic ?? false;
  const hasMetafields = currentTargetTypeDef?.hasMetafields ?? false;
  // Need connection selector for either dynamic types (subtypes) or metafield types
  const needsConnectionForFields = isDynamicTargetType || hasMetafields;

  // Filter connections by selected provider
  const availableConnections = connections.filter(
    (c) => c.provider === provider && c.isActive
  );
  // The chosen connection, or the provider's first active one
  const connectionId = availableConnections.some((c) => c.id === selectedConnectionId)
    ? selectedConnectionId
    : (availableConnections[0]?.id ?? '');

  // Each list below is shown once the answer for the current choices has arrived; until then
  // the previous one stays on screen, and an answer for an earlier choice is ignored
  const sourceFieldsKey = isOpen ? resourceType : null;
  const sourceFields = loadedSourceFields?.items ?? [];
  const isLoadingSourceFields = sourceFieldsKey !== null && loadedSourceFields?.key !== sourceFieldsKey;

  // Subtypes exist for dynamic target types (e.g. metaobject types) and come from a connection
  const subtypesKey =
    isOpen && connectionId && targetType && isDynamicTargetType ? `${connectionId}/${targetType}` : null;
  const targetSubtypes = subtypesKey !== null && loadedSubtypes?.key === subtypesKey ? loadedSubtypes.items : [];
  const isLoadingSubtypes = subtypesKey !== null && loadedSubtypes?.key !== subtypesKey;

  const fieldsRequest = isOpen
    ? targetFieldsRequest(provider, targetType, targetSubtype, isDynamicTargetType, hasMetafields, connectionId)
    : null;
  // The request as a string: the effect below refetches only when it changes
  const targetFieldsKey = fieldsRequest && JSON.stringify(fieldsRequest);
  const targetFields = fieldsRequest?.kind === 'none' ? [] : (loadedTargetFields?.items ?? []);
  const isLoadingTargetFields =
    fieldsRequest !== null && fieldsRequest.kind !== 'none' && loadedTargetFields?.key !== targetFieldsKey;

  const isLoadingFields = isLoadingSourceFields || isLoadingTargetFields;
  const areFieldsReady = loadedSourceFields !== null && (fieldsRequest?.kind === 'none' || loadedTargetFields !== null);

  // Fetch initial metadata (providers, resource types, and node types)
  useEffect(() => {
    const token = getToken();
    if (!token || !isOpen) return;
    let cancelled = false;
    Promise.all([
      providerMetadataApi.getAllProviders(token),
      resourceTypeApi.getAll(token),
      nodeTypeApi.getAll(token),
    ])
      .then(([providersData, resourceTypesData, nodeTypesData]) => {
        if (cancelled) return;
        setProviders(providersData);
        setResourceTypes(resourceTypesData);
        setNodeTypes(nodeTypesData);
      })
      .catch((error: unknown) => console.error('Failed to fetch metadata:', error))
      .finally(() => {
        if (!cancelled) setIsLoadingMetadata(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, isOpen]);

  // Fetch target types when provider changes
  useEffect(() => {
    const token = getToken();
    if (!token || !isOpen) return;
    let cancelled = false;
    Promise.all([
      providerMetadataApi.getTargetTypes(token, provider),
      providerMetadataApi.getTransformers(token, provider),
    ])
      .then(([targetTypesData, transformersData]) => {
        if (cancelled) return;
        setTargetTypes(targetTypesData);
        setTransformers(transformersData);
        if (targetTypesData.length > 0 && !isEditing) {
          setTargetType(targetTypesData[0].key);
        }
      })
      .catch((error: unknown) => console.error('Failed to fetch target types:', error));
    return () => {
      cancelled = true;
    };
  }, [getToken, provider, isOpen, isEditing]);

  // Fetch source fields when resource type changes
  useEffect(() => {
    const token = getToken();
    if (!token || sourceFieldsKey === null) return;
    let cancelled = false;
    resourceTypeApi
      .getFields(token, sourceFieldsKey)
      .then((items) => {
        if (!cancelled) setLoadedSourceFields({ key: sourceFieldsKey, items });
      })
      .catch((error: unknown) => {
        console.error('Failed to fetch source fields:', error);
        if (!cancelled) setLoadedSourceFields((prev) => ({ key: sourceFieldsKey, items: prev?.items ?? [] }));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, sourceFieldsKey]);

  // Fetch subtypes for dynamic target types (e.g., metaobject types)
  useEffect(() => {
    const token = getToken();
    if (!token || subtypesKey === null) return;
    let cancelled = false;
    providerMetadataApi
      .getTargetSubtypes(token, connectionId, targetType)
      .then((items) => {
        if (cancelled) return;
        setLoadedSubtypes({ key: subtypesKey, items });
        if (items.length > 0 && !isEditing) {
          setTargetSubtype(items[0].key);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to fetch target subtypes:', error);
        if (!cancelled) setLoadedSubtypes({ key: subtypesKey, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, subtypesKey, connectionId, targetType, isEditing]);

  // Fetch target fields when provider, target type, subtype or connection changes
  useEffect(() => {
    const token = getToken();
    if (!token || !targetFieldsKey) return;
    const key = targetFieldsKey;
    const wanted = JSON.parse(key) as TargetFieldsRequest;
    if (wanted.kind === 'none') return;
    let cancelled = false;
    const request =
      wanted.kind === 'connection'
        ? providerMetadataApi.getTargetSubtypeFields(token, wanted.connectionId, wanted.targetType, wanted.subtype)
        : providerMetadataApi.getTargetFields(token, wanted.provider, wanted.targetType);
    request
      .then((items) => {
        if (!cancelled) setLoadedTargetFields({ key, items });
      })
      .catch((error: unknown) => {
        console.error('Failed to fetch target fields:', error);
        if (!cancelled) setLoadedTargetFields((prev) => ({ key, items: prev?.items ?? [] }));
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, targetFieldsKey]);

  const previewResourceType = SyncableResourceTypeSchema.safeParse(resourceType);

  // A row added from the not-mapped list without a name match has no source yet; saving it would fail
  const hasUnpickedSource = fieldMappings.some((fm) => !fm.isDeleted && !fm.internalField);

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setSaveError(null);
    let createdNow = false;
    try {
      let setId = mappingSet?.id;

      // Create new mapping set if not editing
      if (!isEditing) {
        const newSet = await onCreateSet({
          provider,
          resourceType,
          targetType,
          targetSubtype: isDynamicTargetType ? targetSubtype : undefined,
          nodeTypeFilter: resourceType === 'node' && nodeTypeFilter.length > 0 ? nodeTypeFilter : undefined,
          isActive,
        });
        setId = newSet.id;
        createdNow = true;
      } else if (mappingSet) {
        // Update mapping set properties (isActive, nodeTypeFilter)
        const updateData: { isActive?: boolean; nodeTypeFilter?: string[] } = {};

        if (mappingSet.isActive !== isActive) {
          updateData.isActive = isActive;
        }

        // Check if nodeTypeFilter changed
        const currentFilter = mappingSet.nodeTypeFilter || [];
        const filterChanged =
          nodeTypeFilter.length !== currentFilter.length ||
          nodeTypeFilter.some(k => !currentFilter.includes(k));

        if (filterChanged) {
          updateData.nodeTypeFilter = nodeTypeFilter;
        }

        // Only call update if something changed
        if (Object.keys(updateData).length > 0) {
          await onUpdateSet(mappingSet.id, updateData);
        }
      }

      if (!setId) return;

      // Process field mappings
      for (const fm of fieldMappings) {
        if (fm.isDeleted && fm.id) {
          await onDeleteFieldMapping(setId, fm.id);
        } else if (fm.isNew && !fm.isDeleted) {
          await onCreateFieldMapping(setId, {
            internalField: fm.internalField,
            externalField: fm.externalField,
            transformer: fm.transformer,
            config: fm.config,
            enabled: fm.enabled,
          });
        } else if (fm.id && !fm.isDeleted) {
          await onUpdateFieldMapping(setId, fm.id, {
            internalField: fm.internalField,
            externalField: fm.externalField,
            transformer: fm.transformer,
            config: fm.config,
            enabled: fm.enabled,
          });
        }
      }

      onClose();
    } catch (error) {
      const text = error instanceof ApiError ? error.message : t('saveFailed');
      setSaveError({ text: createdNow ? t('savedPartly', { error: text }) : text, createdPartly: createdNow });
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

  if (isLoadingMetadata && isOpen) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title={t('loading')} size="3xl">
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <p className="text-sm text-gray-500">{t('loadingMetadata')}</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('edit') : t('create')}
      size="3xl"
    >
      <div className="space-y-6">
        {/* Configuration Section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">{t('settings')}</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
              <span className="ms-2 text-sm font-medium text-gray-700">{isActive ? t('active') : t('inactive')}</span>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="mapping-set-form-provider" className={labelClass}>{t('provider')}</label>
              <select id="mapping-set-form-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as IntegrationProvider)}
                disabled={isEditing}
                className={selectClass}
              >
                {providers.map((p) => (
                  <option key={p.key} value={p.key}>{p.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mapping-set-form-source-type" className={labelClass}>{t('sourceType')}</label>
              <select id="mapping-set-form-source-type"
                value={resourceType}
                onChange={(e) => {
                  const source = e.target.value;
                  setResourceType(source);
                  const allowed = targetTypesFor(source);
                  if (!allowed.some((tt) => tt.key === targetType) && allowed.length > 0) {
                    setTargetType(allowed[0].key);
                    setTargetSubtype('');
                  }
                }}
                disabled={isEditing}
                className={selectClass}
              >
                {resourceTypes.map((rt) => (
                  <option key={rt.key} value={rt.key}>{labels.resourceType(rt.key, rt.label)}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mapping-set-form-target-type" className={labelClass}>{t('targetType')}</label>
              <select id="mapping-set-form-target-type"
                value={targetType}
                onChange={(e) => {
                  setTargetType(e.target.value);
                  setTargetSubtype('');
                }}
                disabled={isEditing}
                className={selectClass}
              >
                {targetTypesFor(resourceType).map((tt) => (
                  <option key={tt.key} value={tt.key}>
                    {labels.targetType(tt.key, tt.label)}
                    {tt.isDynamic ? ` ${t('dynamic')}` : ''}
                    {tt.hasMetafields && !tt.isDynamic ? ` ${t('withMetafields')}` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Connection Selector */}
            {needsConnectionForFields && (
              <div>
                <label htmlFor="mapping-set-form-connection" className={labelClass}>
                  {t('connection')}
                  {hasMetafields && !isDynamicTargetType && (
                    <span className="text-gray-500 font-normal ml-1">{t('forMetafields')}</span>
                  )}
                </label>
                {hasMetafields && !isDynamicTargetType && (
                  <p className="text-xs text-gray-500 mb-2">
                    {t('connectionHint', { provider })}
                  </p>
                )}
                {availableConnections.length === 0 ? (
                  <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                    <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
                    {t('noConnections', { provider })}
                  </div>
                ) : (
                  <select
                    id="mapping-set-form-connection"
                    value={connectionId}
                    onChange={(e) => {
                      setSelectedConnectionId(e.target.value);
                      setTargetSubtype('');
                    }}
                    disabled={isEditing}
                    className={selectClass}
                  >
                    <option value="">{t('chooseConnection')}</option>
                    {availableConnections.map((conn) => (
                      <option key={conn.id} value={conn.id}>{conn.name}</option>
                    ))}
                  </select>
                )}
                {/* Show metafield count when loaded */}
                {hasMetafields && connectionId && !isLoadingTargetFields && (
                  <p className="text-xs text-blue-600 mt-1">
                    {(() => {
                      const metafieldCount = targetFields.filter(f => f.key.startsWith('metafields.')).length;
                      if (metafieldCount === 0) {
                        return t('noMetafields');
                      }
                      return t('metafieldCount', { count: metafieldCount });
                    })()}
                  </p>
                )}
              </div>
            )}

            {/* Dynamic Subtype Selector */}
            {isDynamicTargetType && connectionId && (
              <div>
                <label htmlFor="mapping-set-form-subtype" className={labelClass}>
                  {t('subtype')}
                </label>
                {isLoadingSubtypes ? (
                  <div className="flex items-center gap-2 px-3 py-2 text-sm text-gray-500 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    {t('loading')}
                  </div>
                ) : targetSubtypes.length === 0 ? (
                  <p className="text-sm text-gray-500 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                    {t('noSubtypes')}
                  </p>
                ) : (
                  <select
                    id="mapping-set-form-subtype"
                    value={targetSubtype}
                    onChange={(e) => setTargetSubtype(e.target.value)}
                    disabled={isEditing}
                    className={selectClass}
                  >
                    <option value="">{t('chooseSubtype')}</option>
                    {targetSubtypes.map((st) => (
                      <option key={st.key} value={st.key}>{st.label}</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Node Type Filter (for Node mappings) */}
            {resourceType === 'node' && (
              <NodeTypeFilterPicker nodeTypes={nodeTypes} value={nodeTypeFilter} onChange={setNodeTypeFilter} />
            )}
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-gray-200" />

        <FieldMappingEditor
          fieldMappings={fieldMappings}
          onChange={setFieldMappings}
          sourceFields={sourceFields}
          targetFields={targetFields}
          transformers={transformers}
          isLoadingFields={isLoadingFields}
          areFieldsReady={areFieldsReady}
        />

        {previewResourceType.success && (
          <MappingPreview
            connectionId={connectionId}
            resourceType={previewResourceType.data}
            nodeTypeFilter={resourceType === 'node' ? nodeTypeFilter : []}
            fieldMappings={fieldMappings}
            targetFields={targetFields}
          />
        )}

        {saveError && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {saveError.text}
          </p>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {saveError?.createdPartly ? t('close') : t('cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting || (isEditing && isLoadingFields) || hasUnpickedSource || saveError?.createdPartly}
            isLoading={isSubmitting}
          >
            {isLoadingFields
              ? t('loadingFields')
              : hasUnpickedSource
                ? t('pickSources')
                : isEditing ? t('save') : t('createButton')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}