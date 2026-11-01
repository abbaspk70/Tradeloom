'use client';

import { useState, useEffect } from 'react';
import { Modal, Button } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { COLLECTION_SOURCE_TYPE } from '@tradeloom/contracts';
import {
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
  const [targetSubtypes, setTargetSubtypes] = useState<TargetSubtypeResponse[]>([]);
  const [sourceFields, setSourceFields] = useState<FieldDefinitionResponse[]>([]);
  const [targetFields, setTargetFields] = useState<FieldDefinitionResponse[]>([]);
  const [transformers, setTransformers] = useState<TransformerResponse[]>([]);
  const [nodeTypes, setNodeTypes] = useState<Array<{ id: string; key: string; label: string }>>([]);
  // The page remounts the form (key) on every open, so state starts from the props
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(isOpen);
  const [isLoadingSubtypes, setIsLoadingSubtypes] = useState(false);
  const [isLoadingSourceFields, setIsLoadingSourceFields] = useState(false);
  const [isLoadingTargetFields, setIsLoadingTargetFields] = useState(false);
  const [sourceFieldsLoaded, setSourceFieldsLoaded] = useState(false);
  const [targetFieldsLoaded, setTargetFieldsLoaded] = useState(false);

  // Form state
  const [provider, setProvider] = useState<IntegrationProvider>(mappingSet?.provider ?? 'shopify');
  const [resourceType, setResourceType] = useState(mappingSet?.resourceType ?? 'entity');
  const [targetType, setTargetType] = useState(mappingSet?.targetType ?? '');
  const [targetSubtype, setTargetSubtype] = useState(mappingSet?.targetSubtype ?? '');
  const [selectedConnectionId, setSelectedConnectionId] = useState('');
  const [nodeTypeFilter, setNodeTypeFilter] = useState<string[]>(mappingSet?.nodeTypeFilter ?? []);
  const [isActive, setIsActive] = useState(mappingSet?.isActive ?? true);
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
  const isLoadingFields = isLoadingSourceFields || isLoadingTargetFields;
  const areFieldsReady = sourceFieldsLoaded && targetFieldsLoaded;

  // Filter connections by selected provider
  const availableConnections = connections.filter(
    (c) => c.provider === provider && c.isActive
  );
  // The chosen connection, or the provider's first active one
  const connectionId = availableConnections.some((c) => c.id === selectedConnectionId)
    ? selectedConnectionId
    : (availableConnections[0]?.id ?? '');

  // Fetch initial metadata (providers, resource types, and node types)
  useEffect(() => {
    const fetchMetadata = async () => {
      const token = getToken();
      if (!token || !isOpen) {
        // Not ready to fetch - ensure loading state is false
        setIsLoadingMetadata(false);
        return;
      }

      setIsLoadingMetadata(true);
      try {
        const [providersData, resourceTypesData, nodeTypesData] = await Promise.all([
          providerMetadataApi.getAllProviders(token),
          resourceTypeApi.getAll(token),
          nodeTypeApi.getAll(token),
        ]);
        setProviders(providersData);
        setResourceTypes(resourceTypesData);
        setNodeTypes(nodeTypesData);
      } catch (error) {
        console.error('Failed to fetch metadata:', error);
      } finally {
        setIsLoadingMetadata(false);
      }
    };

    fetchMetadata();
  }, [getToken, isOpen]);

  // Fetch target types when provider changes
  useEffect(() => {
    const fetchTargetTypes = async () => {
      const token = getToken();
      if (!token || !provider) return;

      try {
        const [targetTypesData, transformersData] = await Promise.all([
          providerMetadataApi.getTargetTypes(token, provider),
          providerMetadataApi.getTransformers(token, provider),
        ]);
        setTargetTypes(targetTypesData);
        setTransformers(transformersData);
        if (targetTypesData.length > 0 && !isEditing) {
          setTargetType(targetTypesData[0].key);
        }
      } catch (error) {
        console.error('Failed to fetch target types:', error);
      }
    };

    if (isOpen) fetchTargetTypes();
  }, [getToken, provider, isOpen, isEditing]);

  // Fetch source fields when resource type changes
  useEffect(() => {
    const fetchSourceFields = async () => {
      const token = getToken();
      if (!token || !resourceType) {
        setIsLoadingSourceFields(false);
        setSourceFieldsLoaded(true);
        return;
      }

      setIsLoadingSourceFields(true);
      try {
        const fields = await resourceTypeApi.getFields(token, resourceType);
        setSourceFields(fields);
      } catch (error) {
        console.error('Failed to fetch source fields:', error);
      } finally {
        setIsLoadingSourceFields(false);
        setSourceFieldsLoaded(true);
      }
    };

    if (isOpen) fetchSourceFields();
  }, [getToken, resourceType, isOpen]);

  // Fetch subtypes for dynamic target types (e.g., metaobject types)
  useEffect(() => {
    const fetchSubtypes = async () => {
      const token = getToken();
      // The subtype is kept: an edited set's subtype must survive the first run, before the
      // target types load; the target type and connection selects clear it when changed
      if (!token || !connectionId || !targetType || !isDynamicTargetType) {
        setTargetSubtypes([]);
        return;
      }

      setIsLoadingSubtypes(true);
      try {
        const subtypes = await providerMetadataApi.getTargetSubtypes(token, connectionId, targetType);
        setTargetSubtypes(subtypes);
        if (subtypes.length > 0 && !isEditing) {
          setTargetSubtype(subtypes[0].key);
        }
      } catch (error) {
        console.error('Failed to fetch target subtypes:', error);
        setTargetSubtypes([]);
      } finally {
        setIsLoadingSubtypes(false);
      }
    };

    if (isOpen && targetType) fetchSubtypes();
  }, [getToken, connectionId, targetType, isDynamicTargetType, isOpen, isEditing]);

  // Fetch target fields when provider, target type, or subtype changes
  useEffect(() => {
    const fetchTargetFields = async () => {
      const token = getToken();
      if (!token || !provider || !targetType) {
        setIsLoadingTargetFields(false);
        setTargetFieldsLoaded(true);
        return;
      }

      // For dynamic target types (with subtypes), need a subtype selected
      if (isDynamicTargetType && !targetSubtype) {
        setTargetFields([]);
        setIsLoadingTargetFields(false);
        setTargetFieldsLoaded(true);
        return;
      }

      setIsLoadingTargetFields(true);

      // For types with metafields, need a connection selected
      if (hasMetafields && !connectionId) {
        // Fall back to static fields if no connection
        try {
          const fields = await providerMetadataApi.getTargetFields(token, provider, targetType);
          setTargetFields(fields);
        } catch (error) {
          console.error('Failed to fetch target fields:', error);
        } finally {
          setIsLoadingTargetFields(false);
          setTargetFieldsLoaded(true);
        }
        return;
      }

      try {
        let fields: FieldDefinitionResponse[];

        if (isDynamicTargetType && connectionId && targetSubtype) {
          // Fetch dynamic fields for the subtype (e.g., metaobject types)
          fields = await providerMetadataApi.getTargetSubtypeFields(
            token,
            connectionId,
            targetType,
            targetSubtype,
          );
        } else if (hasMetafields && connectionId) {
          // Fetch base fields + metafield definitions (e.g., collection metafields)
          // Use 'default' as subtype since collections don't have subtypes
          fields = await providerMetadataApi.getTargetSubtypeFields(
            token,
            connectionId,
            targetType,
            'default',
          );
        } else {
          // Fetch static fields for the target type
          fields = await providerMetadataApi.getTargetFields(token, provider, targetType);
        }

        setTargetFields(fields);
      } catch (error) {
        console.error('Failed to fetch target fields:', error);
      } finally {
        setIsLoadingTargetFields(false);
        setTargetFieldsLoaded(true);
      }
    };

    if (isOpen && targetType) fetchTargetFields();
  }, [getToken, provider, targetType, targetSubtype, isDynamicTargetType, hasMetafields, connectionId, isOpen]);

  const handleSubmit = async () => {
    setIsSubmitting(true);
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
      console.error('Failed to save mapping set:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

  if (isLoadingMetadata && isOpen) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Loading..." size="3xl">
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          <p className="text-sm text-gray-500">Loading metadata...</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Mapping Set' : 'Create Mapping Set'}
      size="3xl"
    >
      <div className="space-y-6">
        {/* Configuration Section */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Configuration</h4>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
              <span className="ms-2 text-sm font-medium text-gray-700">{isActive ? 'Active' : 'Inactive'}</span>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Provider</label>
              <select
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
              <label className={labelClass}>Source Type</label>
              <select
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
                  <option key={rt.key} value={rt.key}>{rt.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Target Type</label>
              <select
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
                    {tt.label}
                    {tt.isDynamic ? ' (Dynamic)' : ''}
                    {tt.hasMetafields && !tt.isDynamic ? ' (+ Metafields)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Connection Selector */}
            {needsConnectionForFields && (
              <div>
                <label className={labelClass}>
                  Connection
                  {hasMetafields && !isDynamicTargetType && (
                    <span className="text-gray-400 font-normal ml-1">(for metafields)</span>
                  )}
                </label>
                {hasMetafields && !isDynamicTargetType && (
                  <p className="text-xs text-gray-500 mb-2">
                    Select a connection to load custom metafield definitions from your {provider} store.
                  </p>
                )}
                {availableConnections.length === 0 ? (
                  <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                    <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
                    No active connections for {provider}
                  </div>
                ) : (
                  <select
                    value={connectionId}
                    onChange={(e) => {
                      setSelectedConnectionId(e.target.value);
                      setTargetSubtype('');
                    }}
                    disabled={isEditing}
                    className={selectClass}
                  >
                    <option value="">Select a connection...</option>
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
                        return 'No custom metafields defined in your store. Create metafield definitions in Shopify (Settings → Custom data → ' + (targetType === 'collection' ? 'Collections' : targetType.charAt(0).toUpperCase() + targetType.slice(1) + 's') + ') to map custom fields.';
                      }
                      return `${metafieldCount} metafield${metafieldCount === 1 ? '' : 's'} available for mapping`;
                    })()}
                  </p>
                )}
              </div>
            )}

            {/* Dynamic Subtype Selector */}
            {isDynamicTargetType && connectionId && (
              <div>
                <label className={labelClass}>
                  {currentTargetTypeDef?.subtypeLabel || 'Subtype'}
                </label>
                {isLoadingSubtypes ? (
                  <div className="flex items-center gap-2 px-3 py-2 text-sm text-gray-500 bg-gray-50 rounded-lg border border-gray-200">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    Loading...
                  </div>
                ) : targetSubtypes.length === 0 ? (
                  <p className="text-sm text-gray-500 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                    No subtypes found.
                  </p>
                ) : (
                  <select
                    value={targetSubtype}
                    onChange={(e) => setTargetSubtype(e.target.value)}
                    disabled={isEditing}
                    className={selectClass}
                  >
                    <option value="">Select a type...</option>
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

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting || (isEditing && isLoadingFields)}
            isLoading={isSubmitting}
          >
            {isLoadingFields ? 'Loading fields...' : isEditing ? 'Save Changes' : 'Create Mapping Set'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}