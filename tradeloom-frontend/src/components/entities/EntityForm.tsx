'use client';

import React, { useState } from 'react';
import type { Entity, EntityTreeNode, EntityType, EntityVariant } from '@/types';
import { useTranslations } from 'use-intl';
import { Button, ImageInput } from '@/components/legacy';

interface EntityFormProps {
  entity?: Entity | EntityTreeNode | null;
  parentId?: string | null;
  entityTypes?: EntityType[];
  entityVariants?: EntityVariant[];
  onSubmit: (data: {
    name: string;
    slug?: string;
    image?: string | null;
    imageAltText?: string | null;
    parentId?: string | null;
    entityTypeId?: string | null;
    variantIds?: string[];
  }) => Promise<void>;
  onCancel: () => void;
}

export function EntityForm({ entity, parentId, entityTypes = [], entityVariants = [], onSubmit, onCancel }: EntityFormProps) {
  const t = useTranslations('entities.form');
  const tc = useTranslations('common');
  const [formData, setFormData] = useState({
    name: entity?.name || '',
    slug: entity?.slug || '',
    image: entity?.image || '',
    imageAltText: entity?.imageAltText || '',
    parentId: parentId ?? entity?.parentId ?? '',
    entityTypeId: entity?.entityTypeId ?? '',
  });
  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>(
    entity?.variants?.map(v => v.id) || []
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleVariantToggle = (variantId: string) => {
    setSelectedVariantIds(prev =>
      prev.includes(variantId)
        ? prev.filter(id => id !== variantId)
        : [...prev, variantId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      await onSubmit({
        name: formData.name,
        slug: formData.slug || undefined,
        // Emptied clears the image; the server copies a new address to Cloudinary
        image: formData.image.trim() || null,
        imageAltText: formData.imageAltText.trim() || null,
        parentId: formData.parentId || null,
        entityTypeId: formData.entityTypeId || null,
        variantIds: selectedVariantIds,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : tc('unexpectedError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}

      <div>
        <label htmlFor="entity-form-name" className="block text-sm font-medium text-gray-700 mb-1">{t('name')}</label>
        <input id="entity-form-name"
          type="text"
          required
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          placeholder={t('namePlaceholder')}
        />
      </div>

      <div>
        <label htmlFor="entity-form-slug-optional" className="block text-sm font-medium text-gray-700 mb-1">
          {t('slug')} <span className="text-gray-500">{t('optional')}</span>
        </label>
        <input id="entity-form-slug-optional"
          type="text"
          value={formData.slug}
          onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          placeholder={t('slugPlaceholder')}
        />
      </div>

      <ImageInput
        label={t('image')}
        folder="entities"
        value={formData.image}
        onChange={(image) => setFormData({ ...formData, image })}
      />
      <div>
        <label htmlFor="entity-form-image-alt-text-optional" className="block text-sm font-medium text-gray-700 mb-1">
          {t('altText')} <span className="text-gray-500">{t('optional')}</span>
        </label>
        <input id="entity-form-image-alt-text-optional"
          type="text"
          value={formData.imageAltText}
          onChange={(e) => setFormData({ ...formData, imageAltText: e.target.value })}
          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          placeholder={formData.name || t('altTextPlaceholder')}
        />
      </div>

      {entityTypes.length > 0 && (
        <div>
          <label htmlFor="entity-form-entity-type-optional" className="block text-sm font-medium text-gray-700 mb-1">
            {t('type')} <span className="text-gray-500">{t('optional')}</span>
          </label>
          <select id="entity-form-entity-type-optional"
            value={formData.entityTypeId}
            onChange={(e) => setFormData({ ...formData, entityTypeId: e.target.value })}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          >
            <option value="">{t('noType')}</option>
            {entityTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {entityVariants.length > 0 && (
        <div>
          <span id="entity-form-variants" className="block text-sm font-medium text-gray-700 mb-2">
            {t('variants')} <span className="text-gray-500">{t('optional')}</span>
          </span>
          <div role="group" aria-labelledby="entity-form-variants" className="border border-gray-300 rounded-lg p-3 max-h-48 overflow-y-auto space-y-2">
            {entityVariants.map((variant) => (
              <label
                key={variant.id}
                className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-1 rounded"
              >
                <input
                  type="checkbox"
                  checked={selectedVariantIds.includes(variant.id)}
                  onChange={() => handleVariantToggle(variant.id)}
                  className="h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <span className="text-sm text-gray-700">{variant.name}</span>
              </label>
            ))}
          </div>
          {selectedVariantIds.length > 0 && (
            <p className="text-xs text-gray-500 mt-1">
              {t('variantsChosen', { count: selectedVariantIds.length })}
            </p>
          )}
        </div>
      )}

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {tc('cancel')}
        </Button>
        <Button type="submit" isLoading={isLoading}>
          {entity ? t('update') : t('create')}
        </Button>
      </div>
    </form>
  );
}

