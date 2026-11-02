'use client';

import { useState, useMemo } from 'react';
import { Modal, Pagination } from '@/components/ui';
import { useEntitySearch } from '@/components/entities/useEntitySearch';
import type { GenerateServicesData, ServiceTemplate } from '@/types';

interface VariantSchemaOption {
  key: string;
  label?: string;
  active?: boolean;
}

interface GenerateServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerate: (data: GenerateServicesData) => Promise<void>;
  templates: ServiceTemplate[];
  isLoading?: boolean;
}

export function GenerateServiceModal({
  isOpen,
  onClose,
  onGenerate,
  templates,
  isLoading = false,
}: GenerateServiceModalProps) {
  const [selectedEntities, setSelectedEntities] = useState<Set<string>>(new Set());
  const [selectedTemplates, setSelectedTemplates] = useState<Set<string>>(new Set());
  const [variantSelections, setVariantSelections] = useState<Record<string, Set<string>>>({});
  const [entityVariantSelections, setEntityVariantSelections] = useState<Record<string, Set<string>>>({});
  const [entitySearchQuery, setEntitySearchQuery] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState('SEK');
  const [error, setError] = useState<string | null>(null);

  // Entities are searched on the server; selections are kept by id across pages
  const {
    entities: filteredEntities,
    meta: entityPageMeta,
    isLoading: entitiesLoading,
    setPage: setEntityPage,
  } = useEntitySearch(entitySearchQuery, { enabled: isOpen });

  // Get templates with variants that are selected
  const selectedTemplatesWithVariants = useMemo(() => {
    return Array.from(selectedTemplates)
      .map((id) => templates.find((t) => t.id === id))
      .filter((t) => t?.hasVariants && t?.variantSchema);
  }, [selectedTemplates, templates]);

  const handleEntityToggle = (entityId: string) => {
    const newSet = new Set(selectedEntities);
    if (newSet.has(entityId)) {
      newSet.delete(entityId);
    } else {
      newSet.add(entityId);
    }
    setSelectedEntities(newSet);
  };

  const handleTemplateToggle = (templateId: string) => {
    const newSet = new Set(selectedTemplates);
    if (newSet.has(templateId)) {
      newSet.delete(templateId);
      // Clear variant selections for this template
      const newVariants = { ...variantSelections };
      delete newVariants[templateId];
      setVariantSelections(newVariants);
    } else {
      newSet.add(templateId);
    }
    setSelectedTemplates(newSet);
  };

  const handleVariantOptionToggle = (templateId: string, optionKey: string) => {
    const newVariants = { ...variantSelections };
    if (!newVariants[templateId]) {
      newVariants[templateId] = new Set();
    }
    const optionSet = new Set(newVariants[templateId]);
    if (optionSet.has(optionKey)) {
      optionSet.delete(optionKey);
    } else {
      optionSet.add(optionKey);
    }
    newVariants[templateId] = optionSet;
    setVariantSelections(newVariants);
  };

  const handleEntityVariantToggle = (entityId: string, variantId: string) => {
    const newEntityVariants = { ...entityVariantSelections };
    if (!newEntityVariants[entityId]) {
      newEntityVariants[entityId] = new Set();
    }
    const variantSet = new Set(newEntityVariants[entityId]);
    if (variantSet.has(variantId)) {
      variantSet.delete(variantId);
    } else {
      variantSet.add(variantId);
    }
    newEntityVariants[entityId] = variantSet;
    setEntityVariantSelections(newEntityVariants);
  };

  const handleGenerate = async () => {
    setError(null);

    if (selectedEntities.size === 0) {
      setError('Please select at least one entity');
      return;
    }

    if (selectedTemplates.size === 0) {
      setError('Please select at least one template');
      return;
    }

    // Validate variant selections for templates with variants
    for (const template of selectedTemplatesWithVariants) {
      if (!template) continue;
      const selectedVariants = variantSelections[template.id];
      if (!selectedVariants || selectedVariants.size === 0) {
        setError(`Please select at least one variant option for "${template.name}"`);
        return;
      }
    }

    try {
      await onGenerate({
        entityIds: Array.from(selectedEntities),
        templateIds: Array.from(selectedTemplates),
        variantSelections: Object.fromEntries(
          Object.entries(variantSelections).map(([key, set]) => [key, Array.from(set)])
        ),
        entityVariantSelections: Object.fromEntries(
          Object.entries(entityVariantSelections).map(([key, set]) => [key, Array.from(set)])
        ),
        // No price: the repairs are not offered on the store until priced
        price: price.trim() ? parseFloat(price) : null,
        currency,
      });

      // Reset form
      setSelectedEntities(new Set());
      setSelectedTemplates(new Set());
      setVariantSelections({});
      setEntityVariantSelections({});
      setEntitySearchQuery('');
      setPrice('');
      setCurrency('SEK');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate services');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Generate Services from Templates">
      <div className="space-y-6 max-h-[70vh] overflow-y-auto">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Entities Selection */}
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Select Entities</h3>

          {/* Search Input */}
          <input
            type="text"
            placeholder="Search entities..."
            value={entitySearchQuery}
            onChange={(e) => setEntitySearchQuery(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <div className="space-y-2 max-h-64 overflow-y-auto border border-gray-200 rounded-lg p-3">
            {entitiesLoading && filteredEntities.length === 0 ? (
              <p className="text-sm text-gray-500">Loading…</p>
            ) : filteredEntities.length === 0 ? (
              <p className="text-sm text-gray-500">
                {entitySearchQuery ? 'No entities match your search' : 'No entities available'}
              </p>
            ) : (
              filteredEntities.map((entity) => (
                <div key={entity.id}>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedEntities.has(entity.id)}
                      onChange={() => handleEntityToggle(entity.id)}
                      className="w-4 h-4 rounded border-gray-300"
                    />
                    <span className="text-sm text-gray-700">{entity.name}</span>
                  </label>

                  {/* Entity Variants for this Entity */}
                  {selectedEntities.has(entity.id) && entity.variants && entity.variants.length > 0 && (
                    <div className="ml-6 mt-2 space-y-2 p-2 bg-gray-50 rounded">
                      <p className="text-xs font-medium text-gray-600 mb-2">Variants:</p>
                      {entity.variants.map((variant) => (
                        <label key={variant.id} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={entityVariantSelections[entity.id]?.has(variant.id) || false}
                            onChange={() => handleEntityVariantToggle(entity.id, variant.id)}
                            className="w-3 h-3 rounded border-gray-300"
                          />
                          <span className="text-xs text-gray-600">{variant.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          {entityPageMeta && (
            <Pagination meta={entityPageMeta} onPageChange={setEntityPage} disabled={entitiesLoading} />
          )}
          <p className="text-xs text-gray-500 mt-2">
            Selected: {selectedEntities.size} entity/entities
          </p>
        </div>

        {/* Templates Selection */}
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Select Templates</h3>
          <div className="space-y-2 max-h-48 overflow-y-auto border border-gray-200 rounded-lg p-3">
            {templates.length === 0 ? (
              <p className="text-sm text-gray-500">No templates available</p>
            ) : (
              templates.map((template) => (
                <div key={template.id}>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedTemplates.has(template.id)}
                      onChange={() => handleTemplateToggle(template.id)}
                      className="w-4 h-4 rounded border-gray-300"
                    />
                    <span className="text-sm text-gray-700">{template.name}</span>
                  </label>

                  {/* Variant Options for this Template */}
                  {selectedTemplates.has(template.id) && template.hasVariants && template.variantSchema && (
                    <div className="ml-6 mt-2 space-y-2 p-2 bg-gray-50 rounded">
                      {(() => {
                        const schema = template.variantSchema as { options?: VariantSchemaOption[] };
                        const options = (schema?.options || []).filter((opt) => opt.active !== false);
                        return options.length === 0 ? (
                          <p className="text-xs text-gray-500">No variant options available</p>
                        ) : (
                          options.map((option) => (
                            <label key={option.key} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={variantSelections[template.id]?.has(option.key) || false}
                                onChange={() => handleVariantOptionToggle(template.id, option.key)}
                                className="w-3 h-3 rounded border-gray-300"
                              />
                              <span className="text-xs text-gray-600">
                                {option.label || option.key}
                              </span>
                            </label>
                          ))
                        );
                      })()}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          <p className="text-xs text-gray-500 mt-2">
            Selected: {selectedTemplates.size} template/templates
          </p>
        </div>

        {/* Price and Currency */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Price</label>
            <input
              type="number"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="No price"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
            {!price.trim() && (
              <p className="mt-1 text-xs text-gray-500">Without a price the repairs are not offered on the store until one is set.</p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            >
              <option value="SEK">SEK</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
              <option value="GBP">GBP</option>
            </select>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3 justify-end pt-4 border-t">
          <button
            onClick={onClose}
            disabled={isLoading}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleGenerate}
            disabled={isLoading}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {isLoading ? 'Generating...' : 'Generate Services'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

