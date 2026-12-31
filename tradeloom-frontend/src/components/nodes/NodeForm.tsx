'use client';

import React, { useState } from 'react';
import { useTranslations } from 'use-intl';
import type { Node, NodeGroup, NodeType, CreateNodeData } from '@/types';
import { Button, ImageInput, RichTextEditor, stripTrailingEmptyBlocks } from '@/components/legacy';
import { EntityPicker } from '@/components/entities/EntityPicker';

interface NodeFormProps {
  node?: Node | null;
  parentId?: string | null;
  nodeGroups?: NodeGroup[];
  nodeTypes?: NodeType[];
  onSubmit: (data: CreateNodeData) => Promise<void>;
  onCancel: () => void;
}

export function NodeForm({ node, parentId, nodeGroups = [], nodeTypes = [], onSubmit, onCancel }: NodeFormProps) {
  const t = useTranslations('pages.form');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const [formData, setFormData] = useState({
    name: node?.name || '',
    slug: node?.slug || '',
    title: node?.title || '',
    shortDescription: node?.shortDescription || '',
    descriptionHtml: node?.descriptionHtml || '',
    isActive: node?.isActive ?? true,
    isMenuItem: node?.isMenuItem ?? false,
    isPrimary: node?.isPrimary ?? false,
    entityId: node?.entityId || '',
    nodeGroupId: node?.nodeGroupId || '',
    nodeTypeId: node?.nodeTypeId || '',
    parentId: parentId ?? node?.parentId ?? '',
    image: node?.image || '',
    imageAltText: node?.imageAltText || '',
    seoTitle: node?.seoTitle || '',
    seoDescription: node?.seoDescription || '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'basic' | 'content' | 'seo'>('basic');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      await onSubmit({
        name: formData.name,
        slug: formData.slug || undefined,
        title: formData.title || null,
        shortDescription: stripTrailingEmptyBlocks(formData.shortDescription) || null,
        descriptionHtml: stripTrailingEmptyBlocks(formData.descriptionHtml) || null,
        isActive: formData.isActive,
        isMenuItem: formData.isMenuItem,
        isPrimary: formData.isPrimary,
        // Emptied fields clear (null); only slug, which cannot be empty, is left out
        entityId: formData.entityId || null,
        nodeGroupId: formData.nodeGroupId || null,
        nodeTypeId: formData.nodeTypeId || null,
        parentId: formData.parentId || null,
        // Emptied clears them; the server copies a new address to Cloudinary
        image: formData.image.trim() || null,
        imageAltText: formData.imageAltText.trim() || null,
        seoTitle: formData.seoTitle || null,
        seoDescription: formData.seoDescription || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : tc('unexpectedError'));
    } finally {
      setIsLoading(false);
    }
  };

  const inputClass = "block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm";
  const labelClass = "block text-sm font-medium text-gray-700 mb-1";
  const tabClass = (tab: string) => `px-4 py-2 text-sm font-medium rounded-t-lg ${activeTab === tab ? 'bg-white border-t border-l border-r border-gray-200 text-blue-600' : 'text-gray-500 hover:text-gray-700'}`;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
      )}

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <div className="flex gap-1">
          <button type="button" className={tabClass('basic')} onClick={() => setActiveTab('basic')}>{t('basic')}</button>
          <button type="button" className={tabClass('content')} onClick={() => setActiveTab('content')}>{t('content')}</button>
          <button type="button" className={tabClass('seo')} onClick={() => setActiveTab('seo')}>{t('seo')}</button>
        </div>
      </div>

      <div className="min-h-[420px]">
      {/* Basic Tab */}
      {activeTab === 'basic' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="node-form-name" className={labelClass}>{tk('nameRequired')}</label>
              <input id="node-form-name" type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={inputClass} placeholder={t('namePlaceholder')} />
            </div>
            <div>
              <label htmlFor="node-form-slug-optional" className={labelClass}>{tk('slug')} <span className="text-gray-500">{t('optional')}</span></label>
              <input id="node-form-slug-optional" type="text" value={formData.slug} onChange={(e) => setFormData({ ...formData, slug: e.target.value })} className={inputClass} placeholder={tk('slugPlaceholder')} />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="node-form-entity" className={labelClass}>{t('entity')}</label>
              <EntityPicker id="node-form-entity"
                value={formData.entityId}
                onChange={(entity) => setFormData({ ...formData, entityId: entity?.id ?? '' })}
                placeholder={t('noEntity')}
              />
            </div>
            <div>
              <label htmlFor="node-form-page-group" className={labelClass}>{t('group')}</label>
              <select id="node-form-page-group" value={formData.nodeGroupId} onChange={(e) => setFormData({ ...formData, nodeGroupId: e.target.value })} className={inputClass}>
                <option value="">{t('none')}</option>
                {nodeGroups.map((ng) => (<option key={ng.id} value={ng.id}>{ng.name}</option>))}
              </select>
            </div>
            <div>
              <label htmlFor="node-form-page-type" className={labelClass}>{t('type')}</label>
              <select id="node-form-page-type" value={formData.nodeTypeId} onChange={(e) => setFormData({ ...formData, nodeTypeId: e.target.value })} className={inputClass}>
                <option value="">{t('none')}</option>
                {nodeTypes.map((nt) => (<option key={nt.id} value={nt.id}>{nt.label}</option>))}
              </select>
            </div>
          </div>

          <div className="flex gap-6">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isActive} onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-sm text-gray-700">{tk('active')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isMenuItem} onChange={(e) => setFormData({ ...formData, isMenuItem: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-sm text-gray-700">{t('menuItem')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isPrimary} onChange={(e) => setFormData({ ...formData, isPrimary: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-sm text-gray-700">{t('primary')}</span>
            </label>
          </div>
        </div>
      )}

      {/* Content Tab */}
      {activeTab === 'content' && (
        <div className="space-y-4">
          <div>
            <label htmlFor="node-form-title" className={labelClass}>{t('title')}</label>
            <input id="node-form-title" type="text" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={inputClass} placeholder={t('titlePlaceholder')} />
          </div>

          <div>
            <label htmlFor="node-form-short-description" className={labelClass}>{t('shortDescription')}</label>
            <textarea id="node-form-short-description" value={formData.shortDescription} onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })} className={inputClass} rows={2} placeholder={t('shortDescriptionPlaceholder')} />
          </div>

          <div>
            <span id="node-form-description" className={labelClass}>{t('description')}</span>
            <RichTextEditor labelledBy="node-form-description"
              value={formData.descriptionHtml}
              onChange={(html) => setFormData({ ...formData, descriptionHtml: html })}
              minHeight={160}
            />
          </div>

          <ImageInput
            label={t('image')}
            folder="nodes"
            emptyHint={t('imageEmpty')}
            value={formData.image}
            onChange={(image) => setFormData({ ...formData, image })}
          />
          <div>
            <label htmlFor="node-form-image-alt-text" className={labelClass}>{t('altText')}</label>
            <input id="node-form-image-alt-text" type="text" value={formData.imageAltText} onChange={(e) => setFormData({ ...formData, imageAltText: e.target.value })} className={inputClass} placeholder={t('altTextPlaceholder')} />
          </div>
        </div>
      )}

      {/* SEO Tab */}
      {activeTab === 'seo' && (
        <div className="space-y-4">
          <div>
            <label htmlFor="node-form-seo-title" className={labelClass}>{t('seoTitle')}</label>
            <input id="node-form-seo-title" type="text" value={formData.seoTitle} onChange={(e) => setFormData({ ...formData, seoTitle: e.target.value })} className={inputClass} placeholder={t('seoTitlePlaceholder')} />
          </div>

          <div>
            <label htmlFor="node-form-seo-description" className={labelClass}>{t('seoDescription')}</label>
            <textarea id="node-form-seo-description" value={formData.seoDescription} onChange={(e) => setFormData({ ...formData, seoDescription: e.target.value })} className={inputClass} rows={3} placeholder={t('seoDescriptionPlaceholder')} />
          </div>
        </div>
      )}

      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <Button type="button" variant="secondary" onClick={onCancel}>{tc('cancel')}</Button>
        <Button type="submit" isLoading={isLoading}>{node ? tk('update') : tk('create')}</Button>
      </div>
    </form>
  );
}

