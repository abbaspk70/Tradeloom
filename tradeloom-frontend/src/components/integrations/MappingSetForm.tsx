'use client';

import { useState, useEffect, useId } from 'react';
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
  FieldTransformer,
  ExternalConnection,
} from '@/types';

interface LocalFieldMapping {
  id?: string;
  internalField: string;
  externalField: string;
  transformer: FieldTransformer;
  config?: Record<string, unknown>;
  enabled: boolean;
  isNew?: boolean;
  isDeleted?: boolean;
}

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
  const formId = useId(); // Stable ID for generating unique keys

  // Metadata from API
  const [providers, setProviders] = useState<ProviderMetadataResponse[]>([]);
  const [resourceTypes, setResourceTypes] = useState<ResourceTypeResponse[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetTypeResponse[]>([]);
  const [targetSubtypes, setTargetSubtypes] = useState<TargetSubtypeResponse[]>([]);
  const [sourceFields, setSourceFields] = useState<FieldDefinitionResponse[]>([]);
  const [targetFields, setTargetFields] = useState<FieldDefinitionResponse[]>([]);
  const [transformers, setTransformers] = useState<TransformerResponse[]>([]);
  const [nodeTypes, setNodeTypes] = useState<Array<{ id: string; key: string; label: string }>>([]);
  const [isLoadingMetadata, setIsLoadingMetadata] = useState(false);
  const [isLoadingSubtypes, setIsLoadingSubtypes] = useState(false);
  const [isLoadingSourceFields, setIsLoadingSourceFields] = useState(false);
  const [isLoadingTargetFields, setIsLoadingTargetFields] = useState(false);
  const [sourceFieldsLoaded, setSourceFieldsLoaded] = useState(false);
  const [targetFieldsLoaded, setTargetFieldsLoaded] = useState(false);

  // Form state
  const [provider, setProvider] = useState<IntegrationProvider>('shopify');
  const [resourceType, setResourceType] = useState('entity');
  const [targetType, setTargetType] = useState('');
  const [targetSubtype, setTargetSubtype] = useState('');
  const [selectedConnectionId, setSelectedConnectionId] = useState('');
  const [nodeTypeFilter, setNodeTypeFilter] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [fieldMappings, setFieldMappings] = useState<LocalFieldMapping[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Ensure consistent hydration by only rendering after mount
  useEffect(() => {
    setMounted(true);
  }, []);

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
      if (!token || !selectedConnectionId || !targetType || !isDynamicTargetType) {
        setTargetSubtypes([]);
        setTargetSubtype('');
        return;
      }

      setIsLoadingSubtypes(true);
      try {
        const subtypes = await providerMetadataApi.getTargetSubtypes(token, selectedConnectionId, targetType);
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
  }, [getToken, selectedConnectionId, targetType, isDynamicTargetType, isOpen, isEditing]);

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
      if (hasMetafields && !selectedConnectionId) {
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

        if (isDynamicTargetType && selectedConnectionId && targetSubtype) {
          // Fetch dynamic fields for the subtype (e.g., metaobject types)
          fields = await providerMetadataApi.getTargetSubtypeFields(
            token,
            selectedConnectionId,
            targetType,
            targetSubtype,
          );
        } else if (hasMetafields && selectedConnectionId) {
          // Fetch base fields + metafield definitions (e.g., collection metafields)
          // Use 'default' as subtype since collections don't have subtypes
          fields = await providerMetadataApi.getTargetSubtypeFields(
            token,
            selectedConnectionId,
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
  }, [getToken, provider, targetType, targetSubtype, isDynamicTargetType, hasMetafields, selectedConnectionId, isOpen]);


  // Initialize form state when editing or opening modal
  useEffect(() => {
    if (!isOpen) return; // Only initialize when modal is open

    // Reset loaded flags so field mappings wait for fresh data
    setSourceFieldsLoaded(false);
    setTargetFieldsLoaded(false);
    setIsLoadingMetadata(true); // Will be set to false by fetch effect

    if (mappingSet) {
      setProvider(mappingSet.provider);
      setResourceType(mappingSet.resourceType);
      setTargetType(mappingSet.targetType);
      setTargetSubtype(mappingSet.targetSubtype || '');
      setNodeTypeFilter(mappingSet.nodeTypeFilter || []);
      setIsActive(mappingSet.isActive);
      setFieldMappings(
        (mappingSet.fieldMappings || []).map((fm) => ({
          id: fm.id,
          internalField: fm.internalField,
          externalField: fm.externalField,
          transformer: fm.transformer,
          config: fm.config || undefined,
          enabled: fm.enabled,
        }))
      );
    } else {
      setProvider('shopify');
      setResourceType('entity');
      setTargetType('');
      setTargetSubtype('');
      setSelectedConnectionId('');
      setNodeTypeFilter([]);
      setIsActive(true);
      setFieldMappings([]);
    }
  }, [mappingSet, isOpen]);

  // Auto-select first available connection when provider changes
  useEffect(() => {
    if (availableConnections.length > 0 && !selectedConnectionId) {
      setSelectedConnectionId(availableConnections[0].id);
    } else if (availableConnections.length === 0) {
      setSelectedConnectionId('');
    }
  }, [availableConnections, selectedConnectionId]);

  const addFieldMapping = () => {
    setFieldMappings([
      ...fieldMappings,
      {
        internalField: sourceFields[0]?.key || '',
        externalField: targetFields[0]?.key || '',
        transformer: 'string',
        enabled: true,
        isNew: true,
      },
    ]);
  };

  const updateFieldMapping = (index: number, updates: Partial<LocalFieldMapping>) => {
    setFieldMappings(
      fieldMappings.map((fm, i) => (i === index ? { ...fm, ...updates } : fm))
    );
  };

  const removeFieldMapping = (index: number) => {
    const fm = fieldMappings[index];
    if (fm.id) {
      // Mark existing mapping for deletion
      setFieldMappings(
        fieldMappings.map((f, i) => (i === index ? { ...f, isDeleted: true } : f))
      );
    } else {
      // Remove new mapping
      setFieldMappings(fieldMappings.filter((_, i) => i !== index));
    }
  };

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

  const visibleMappings = fieldMappings.filter((fm) => !fm.isDeleted);

  // Group source fields by their group property for optgroup rendering
  const groupedSourceFields = (() => {
    const groups: { label: string; fields: FieldDefinitionResponse[] }[] = [];
    const seen = new Map<string, FieldDefinitionResponse[]>();
    for (const f of sourceFields) {
      const g = f.group || 'Other';
      if (!seen.has(g)) {
        const arr: FieldDefinitionResponse[] = [];
        seen.set(g, arr);
        groups.push({ label: g, fields: arr });
      }
      seen.get(g)!.push(f);
    }
    return groups;
  })();

  // Group target fields: standard fields vs metafields
  const groupedTargetFields = (() => {
    const standardFields = targetFields.filter(f => !f.key.startsWith('metafields.'));
    const metafields = targetFields.filter(f => f.key.startsWith('metafields.'));
    const groups: { label: string; fields: FieldDefinitionResponse[] }[] = [];

    if (standardFields.length > 0) {
      groups.push({ label: 'Standard Fields', fields: standardFields });
    }
    if (metafields.length > 0) {
      groups.push({ label: 'Metafields (Custom)', fields: metafields });
    }

    return groups;
  })();


  const selectClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed';
  const selectSmClass = 'w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500';
  const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

  // Don't render until after hydration to prevent mismatch
  if (!mounted) {
    return null;
  }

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
                    value={selectedConnectionId}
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
                {hasMetafields && selectedConnectionId && !isLoadingTargetFields && (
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
            {isDynamicTargetType && selectedConnectionId && (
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
              <div className="col-span-3">
                <label className={labelClass}>
                  Include Services for Node Types
                  <span className="text-gray-400 font-normal ml-1">(optional)</span>
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  Only include entity services in sync payload when the node is one of these types. Leave empty to include services for all node types.
                </p>
                {nodeTypes.length === 0 ? (
                  <p className="text-sm text-gray-500 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
                    No node types defined. Create node types first to use this filter.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {nodeTypes.map((nt) => {
                      const isSelected = nodeTypeFilter.includes(nt.key);
                      return (
                        <button
                          key={nt.key}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setNodeTypeFilter(nodeTypeFilter.filter((k) => k !== nt.key));
                            } else {
                              setNodeTypeFilter([...nodeTypeFilter, nt.key]);
                            }
                          }}
                          className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                            isSelected
                              ? 'bg-blue-50 border-blue-300 text-blue-700'
                              : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400'
                          }`}
                        >
                          {nt.label}
                          {isSelected && (
                            <span className="ml-1.5 text-blue-500">✓</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
                {nodeTypeFilter.length > 0 && (
                  <p className="text-xs text-blue-600 mt-2">
                    Services will be included in sync payload only for nodes of type: {nodeTypeFilter.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-gray-200" />

        {/* Field Mappings Section */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold text-gray-900 uppercase tracking-wide">Field Mappings</h4>
              {visibleMappings.length > 0 && (
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-medium text-blue-700 bg-blue-100 rounded-full">
                  {visibleMappings.length}
                </span>
              )}
            </div>
            <Button onClick={addFieldMapping} size="sm" disabled={!areFieldsReady}>
              + Add Field
            </Button>
          </div>

          {visibleMappings.length === 0 && !isLoadingFields ? (
            <div className="flex flex-col items-center justify-center py-8 border-2 border-dashed border-gray-200 rounded-lg">
              <svg className="w-10 h-10 text-gray-300 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
              </svg>
              <p className="text-sm text-gray-500">No field mappings yet</p>
              <p className="text-xs text-gray-400 mt-1">Click &quot;+ Add Field&quot; to map source fields to target fields</p>
            </div>
          ) : (
            <div className="space-y-2 relative">
              {/* Loading overlay */}
              {isLoadingFields && visibleMappings.length > 0 && (
                <div className="absolute inset-0 bg-white/70 z-10 flex items-center justify-center rounded-lg backdrop-blur-[1px]">
                  <div className="flex items-center gap-2 px-4 py-2 bg-white rounded-lg shadow-sm border border-gray-200 text-sm text-gray-600">
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                    Loading field definitions...
                  </div>
                </div>
              )}

              {/* Column headers */}
              <div className="grid grid-cols-12 gap-3 items-center px-3 pb-1">
                <div className="col-span-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Source Field</div>
                <div className="col-span-4 text-xs font-medium text-gray-500 uppercase tracking-wider">Target Field</div>
                <div className="col-span-3 text-xs font-medium text-gray-500 uppercase tracking-wider">Transformer</div>
                <div className="col-span-1"></div>
              </div>

              {fieldMappings.map((fm, index) => {
                if (fm.isDeleted) return null;
                return (
                  <div
                    key={fm.id || `${formId}-new-${index}`}
                    className={`group rounded-lg border transition-colors ${
                      fm.enabled
                        ? 'bg-white border-gray-200 hover:border-gray-300'
                        : 'bg-gray-50 border-gray-200 opacity-60'
                    }`}
                  >
                    <div className="grid grid-cols-12 gap-3 items-center p-3">
                      {/* Source Field */}
                      <div className="col-span-4">
                        <select
                          value={fm.internalField}
                          onChange={(e) =>
                            updateFieldMapping(index, { internalField: e.target.value })
                          }
                          className={selectSmClass}
                        >
                          {!sourceFields.find((f) => f.key === fm.internalField) && fm.internalField && (
                            <option value={fm.internalField}>{fm.internalField} (loading...)</option>
                          )}
                          {groupedSourceFields.length > 1
                            ? groupedSourceFields.map((group) => (
                                <optgroup key={group.label} label={group.label}>
                                  {group.fields.map((f) => (
                                    <option key={f.key} value={f.key}>{f.label}</option>
                                  ))}
                                </optgroup>
                              ))
                            : sourceFields.map((f) => (
                                <option key={f.key} value={f.key}>{f.label}</option>
                              ))}
                        </select>
                      </div>

                      {/* Target Field */}
                      <div className="col-span-4">
                        <select
                          value={fm.externalField}
                          onChange={(e) =>
                            updateFieldMapping(index, { externalField: e.target.value })
                          }
                          className={selectSmClass}
                        >
                          {!targetFields.find((f) => f.key === fm.externalField) && fm.externalField && (
                            <option value={fm.externalField}>{fm.externalField} (loading...)</option>
                          )}
                          {groupedTargetFields.length > 1
                            ? groupedTargetFields.map((group) => (
                                <optgroup key={group.label} label={group.label}>
                                  {group.fields.map((f) => (
                                    <option key={f.key} value={f.key}>
                                      {f.label}{f.required ? ' *' : ''}
                                    </option>
                                  ))}
                                </optgroup>
                              ))
                            : targetFields.map((f) => (
                                <option key={f.key} value={f.key}>
                                  {f.label}{f.required ? ' *' : ''}
                                </option>
                              ))}
                        </select>
                      </div>

                      {/* Transformer */}
                      <div className="col-span-3">
                        <select
                          value={fm.transformer}
                          onChange={(e) =>
                            updateFieldMapping(index, {
                              transformer: e.target.value as FieldTransformer,
                            })
                          }
                          className={selectSmClass}
                        >
                          {transformers.map((t) => (
                            <option key={t.key} value={t.key}>{t.label}</option>
                          ))}
                        </select>
                      </div>

                      {/* Actions */}
                      <div className="col-span-1 flex items-center justify-end gap-1">
                        <button
                          onClick={() => updateFieldMapping(index, { enabled: !fm.enabled })}
                          title={fm.enabled ? 'Disable mapping' : 'Enable mapping'}
                          className={`p-1 rounded transition-colors ${
                            fm.enabled
                              ? 'text-green-600 hover:bg-green-50'
                              : 'text-gray-400 hover:bg-gray-100'
                          }`}
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            {fm.enabled ? (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            ) : (
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                            )}
                          </svg>
                        </button>
                        <button
                          onClick={() => removeFieldMapping(index)}
                          title="Remove mapping"
                          className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {/* Transformer Config (shown when transformer has configSchema) */}
                    {(() => {
                      const transformerDef = transformers.find((t) => t.key === fm.transformer);
                      const schema = transformerDef?.configSchema as {
                        properties?: Record<string, {
                          type?: string;
                          enum?: string[];
                          description?: string;
                        }>;
                      } | undefined;
                      if (!schema?.properties) return null;

                      const properties = Object.entries(schema.properties);
                      if (properties.length === 0) return null;

                      return (
                        <div className="px-3 pb-3 pt-0">
                          <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-3">
                            <p className="text-xs font-medium text-blue-700 mb-2">Transformer Config</p>
                            <div className="grid grid-cols-2 gap-3">
                              {properties.map(([propKey, propSchema]) => (
                                <div key={propKey}>
                                  <label className="block text-xs font-medium text-gray-600 mb-1">
                                    {propKey}
                                  </label>
                                  {propSchema.enum ? (
                                    <select
                                      value={(fm.config?.[propKey] as string) || ''}
                                      onChange={(e) =>
                                        updateFieldMapping(index, {
                                          config: { ...fm.config, [propKey]: e.target.value },
                                        })
                                      }
                                      className={selectSmClass}
                                    >
                                      <option value="">Select...</option>
                                      {propSchema.enum.map((val) => (
                                        <option key={val} value={val}>{val}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      value={(fm.config?.[propKey] as string) || ''}
                                      onChange={(e) =>
                                        updateFieldMapping(index, {
                                          config: { ...fm.config, [propKey]: e.target.value },
                                        })
                                      }
                                      placeholder={propSchema.description || propKey}
                                      className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                    />
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>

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