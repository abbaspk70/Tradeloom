'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  CollectionRuleSetTemplateResponse,
  CreateCollectionRuleSetTemplateDto,
  UpdateCollectionRuleSetTemplateDto,
  CollectionRuleSetTemplateRule,
  resourceTypeApi,
  ResourceTypeResponse,
  entityTypeApi,
  nodeTypeApi,
} from '@/lib/api';
import type { IntegrationProvider } from '@/types';
import { Button } from '@/components/ui';
import { useEscapeKey } from '@/components/ui/use-escape-key';

interface TypeOption {
  key: string;
  label: string;
}

interface CollectionRuleTemplateFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (dto: CreateCollectionRuleSetTemplateDto | UpdateCollectionRuleSetTemplateDto) => Promise<void>;
  template: CollectionRuleSetTemplateResponse | null;
  provider?: IntegrationProvider;
}

const defaultRule: CollectionRuleSetTemplateRule = {
  column: 'tag',
  relation: 'equals',
  value: {
    source: 'domain',
    resource: 'entity',
    field: 'slug',
    template: '{value}',
  },
};

export function CollectionRuleTemplateForm({
  isOpen,
  onClose,
  onSave,
  template,
  provider = 'shopify',
}: CollectionRuleTemplateFormProps) {
  const { getToken } = useAuth();
  const [resourceTypes, setResourceTypes] = useState<ResourceTypeResponse[]>([]);
  const [entityTypes, setEntityTypes] = useState<TypeOption[]>([]);
  const [nodeTypes, setNodeTypes] = useState<TypeOption[]>([]);
  // The parent remounts the form (key) each time it opens, so state starts from props
  const [resourceType, setResourceType] = useState(template?.resourceType ?? 'entity');
  const [resourceTypeKey, setResourceTypeKey] = useState(template?.resourceTypeKey ?? '');
  const [matchPolicy, setMatchPolicy] = useState<'all' | 'any'>(
    (template?.matchPolicy as 'all' | 'any' | undefined) ?? 'all',
  );
  const [rules, setRules] = useState<CollectionRuleSetTemplateRule[]>(
    template ? template.rules : [{ ...defaultRule }],
  );
  const [isActive, setIsActive] = useState(template?.isActive ?? true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      const token = getToken();
      if (!token) return;
      try {
        const [resourceTypesData, entityTypesData, nodeTypesData] = await Promise.all([
          resourceTypeApi.getAll(token),
          entityTypeApi.getAll(token),
          nodeTypeApi.getAll(token),
        ]);
        setResourceTypes(resourceTypesData);
        setEntityTypes(entityTypesData.map((t) => ({ key: t.key, label: t.label })));
        setNodeTypes(nodeTypesData.map((t) => ({ key: t.key, label: t.label })));
      } catch (err) {
        console.error('Failed to fetch types:', err);
      }
    };
    if (isOpen) fetchData();
  }, [getToken, isOpen]);

  // Get available type keys based on selected resource type
  const getResourceTypeKeyOptions = (): TypeOption[] => {
    if (resourceType === 'entity') {
      return entityTypes;
    } else if (resourceType === 'node') {
      return nodeTypes;
    }
    return [];
  };

  const resourceTypeKeyOptions = getResourceTypeKeyOptions();
  const showKeyDropdown = resourceType === 'entity' || resourceType === 'node';

  // Get available source fields based on selected resource type
  const getSourceFieldOptions = (): { value: string; label: string }[] => {
    if (resourceType === 'entity') {
      return [
        { value: 'name', label: 'Name' },
        { value: 'slug', label: 'Slug' },
        { value: 'image', label: 'Image URL' },
        { value: 'parent.name', label: 'Parent Name' },
        { value: 'parent.slug', label: 'Parent Slug' },
        { value: 'entityType.key', label: 'Entity Type Key' },
        { value: 'entityType.label', label: 'Entity Type Label' },
      ];
    } else if (resourceType === 'node') {
      return [
        { value: 'name', label: 'Name' },
        { value: 'slug', label: 'Slug' },
        { value: 'title', label: 'Title' },
        { value: 'shortDescription', label: 'Short Description' },
        { value: 'seoTitle', label: 'SEO Title' },
        { value: 'seoDescription', label: 'SEO Description' },
        { value: 'image', label: 'Image URL' },
        { value: 'imageAltText', label: 'Image Alt Text' },
        { value: 'entity.name', label: 'Entity Name' },
        { value: 'entity.slug', label: 'Entity Slug' },
        { value: 'nodeType.key', label: 'Node Type Key' },
        { value: 'nodeType.label', label: 'Node Type Label' },
        { value: 'parent.name', label: 'Parent Name' },
        { value: 'parent.slug', label: 'Parent Slug' },
      ];
    } else if (resourceType === 'service') {
      return [
        { value: 'name', label: 'Name' },
        { value: 'slug', label: 'Slug' },
        { value: 'price', label: 'Price' },
        { value: 'entity.name', label: 'Entity Name' },
        { value: 'entity.slug', label: 'Entity Slug' },
        { value: 'serviceTemplate.key', label: 'Service Template Key' },
        { value: 'serviceTemplate.name', label: 'Service Template Name' },
      ];
    }
    return [];
  };

  const sourceFieldOptions = getSourceFieldOptions();


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (template) {
        await onSave({ matchPolicy, rules, isActive });
      } else {
        await onSave({
          provider,
          resourceType,
          resourceTypeKey,
          matchPolicy,
          rules,
          isActive,
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Get the first source field option for the current resource type
  const getDefaultField = (rt: string): string => {
    if (rt === 'entity' || rt === 'node' || rt === 'service') {
      return 'slug';
    }
    return '';
  };

  const addRule = () => {
    const newRule: CollectionRuleSetTemplateRule = {
      column: 'tag',
      relation: 'equals',
      value: {
        source: 'domain',
        resource: resourceType,
        field: getDefaultField(resourceType),
        template: '{value}',
      },
    };
    setRules([...rules, newRule]);
  };

  const removeRule = (index: number) => {
    setRules(rules.filter((_, i) => i !== index));
  };

  const updateRule = (index: number, updates: Partial<CollectionRuleSetTemplateRule>) => {
    const newRules = [...rules];
    newRules[index] = { ...newRules[index], ...updates };
    setRules(newRules);
  };

  const updateRuleValue = (index: number, field: string, value: string) => {
    const newRules = [...rules];
    newRules[index] = {
      ...newRules[index],
      value: { ...newRules[index].value, [field]: value },
    };
    setRules(newRules);
  };


  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div role="dialog" aria-modal="true" aria-labelledby="collection-rule-template-title" className="bg-white rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b">
          <h2 id="collection-rule-template-title" className="text-xl font-semibold">
            {template ? 'Edit' : 'Create'} Collection Rule Template
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="collection-rule-template-form-resource-type" className="block text-sm font-medium text-gray-700 mb-1">
                Resource Type
              </label>
              <select id="collection-rule-template-form-resource-type"
                value={resourceType}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setResourceType(nextType);
                  setResourceTypeKey(''); // Reset key when type changes
                  // Point every rule at the new resource type and its default field
                  setRules((prevRules) =>
                    prevRules.map((rule) => ({
                      ...rule,
                      value: {
                        ...rule.value,
                        resource: nextType,
                        field: getDefaultField(nextType),
                      },
                    })),
                  );
                }}
                disabled={!!template}
                className="w-full px-3 py-2 border rounded-md disabled:bg-gray-100"
              >
                {resourceTypes.map((rt) => (
                  <option key={rt.key} value={rt.key}>{rt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="template-resource-type-key" className="block text-sm font-medium text-gray-700 mb-1">
                Resource Type Key
              </label>
              {showKeyDropdown ? (
                <select id="template-resource-type-key"
                  value={resourceTypeKey}
                  onChange={(e) => setResourceTypeKey(e.target.value)}
                  disabled={!!template}
                  className="w-full px-3 py-2 border rounded-md disabled:bg-gray-100"
                  required
                >
                  <option value="">Select {resourceType === 'entity' ? 'Entity' : 'Node'} Type</option>
                  {resourceTypeKeyOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>{opt.label}</option>
                  ))}
                </select>
              ) : (
                <input id="template-resource-type-key"
                  type="text"
                  value={resourceTypeKey}
                  onChange={(e) => setResourceTypeKey(e.target.value)}
                  disabled={!!template}
                  placeholder="e.g., service template key"
                  className="w-full px-3 py-2 border rounded-md disabled:bg-gray-100"
                  required
                />
              )}
            </div>
          </div>

          <div>
            <label htmlFor="collection-rule-template-form-match-policy" className="block text-sm font-medium text-gray-700 mb-1">
              Match Policy
            </label>
            <select id="collection-rule-template-form-match-policy"
              value={matchPolicy}
              onChange={(e) => setMatchPolicy(e.target.value as 'all' | 'any')}
              className="w-full px-3 py-2 border rounded-md"
            >
              <option value="all">All conditions must match</option>
              <option value="any">Any condition can match</option>
            </select>
          </div>

          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <p className="block text-sm font-medium text-gray-700">Rules</p>
              <button
                type="button"
                onClick={addRule}
                className="text-sm text-blue-600 hover:text-blue-800"
              >
                + Add Rule
              </button>
            </div>

            {rules.map((rule, index) => (
              <div key={index} className="border rounded-md p-3 space-y-2 bg-gray-50">
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium text-gray-700">Rule {index + 1}</span>
                  {rules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRule(index)}
                      className="text-xs text-red-600 hover:text-red-800"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={`template-rule-${index}-column`} className="text-xs text-gray-500">Column</label>
                    <select id={`template-rule-${index}-column`}
                      value={rule.column}
                      onChange={(e) => updateRule(index, { column: e.target.value })}
                      className="w-full px-2 py-1 text-sm border rounded"
                    >
                      <option value="tag">Tag</option>
                      <option value="title">Title</option>
                      <option value="product_type">Product Type</option>
                      <option value="vendor">Vendor</option>
                      <option value="variant_title">Variant Title</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`template-rule-${index}-relation`} className="text-xs text-gray-500">Relation</label>
                    <select id={`template-rule-${index}-relation`}
                      value={rule.relation}
                      onChange={(e) => updateRule(index, { relation: e.target.value })}
                      className="w-full px-2 py-1 text-sm border rounded"
                    >
                      <option value="equals">Equals</option>
                      <option value="not_equals">Not Equals</option>
                      <option value="starts_with">Starts With</option>
                      <option value="ends_with">Ends With</option>
                      <option value="contains">Contains</option>
                      <option value="not_contains">Not Contains</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor={`template-rule-${index}-source-field`} className="text-xs text-gray-500">Source Field</label>
                  <select id={`template-rule-${index}-source-field`}
                    value={rule.value.field}
                    onChange={(e) => updateRuleValue(index, 'field', e.target.value)}
                    className="w-full px-2 py-1 text-sm border rounded"
                  >
                    <option value="">Select a field</option>
                    {sourceFieldOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-gray-500">
                    Value Template (use {'{value}'} as placeholder)
                  </label>
                  <input
                    type="text"
                    value={rule.value.template || '{value}'}
                    onChange={(e) => updateRuleValue(index, 'template', e.target.value)}
                    placeholder="e.g., device:{value}"
                    className="w-full px-2 py-1 text-sm border rounded"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isActive"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded"
            />
            <label htmlFor="isActive" className="text-sm text-gray-700">Active</label>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : template ? 'Update' : 'Create'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

