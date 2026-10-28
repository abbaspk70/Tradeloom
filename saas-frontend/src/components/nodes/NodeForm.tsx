'use client';

import React, { useState } from 'react';
import type { Node, NodeTreeNode, Entity, NodeGroup, NodeType, CreateNodeData } from '@/types';
import { Button, RichTextEditor, stripTrailingEmptyBlocks } from '@/components/ui';

interface NodeFormProps {
  node?: Node | NodeTreeNode | null;
  parentId?: string | null;
  entities?: Entity[];
  nodeGroups?: NodeGroup[];
  nodeTypes?: NodeType[];
  onSubmit: (data: CreateNodeData) => Promise<void>;
  onCancel: () => void;
}

export function NodeForm({ node, parentId, entities = [], nodeGroups = [], nodeTypes = [], onSubmit, onCancel }: NodeFormProps) {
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
        title: formData.title || undefined,
        shortDescription: stripTrailingEmptyBlocks(formData.shortDescription) || undefined,
        descriptionHtml: stripTrailingEmptyBlocks(formData.descriptionHtml) || undefined,
        isActive: formData.isActive,
        isMenuItem: formData.isMenuItem,
        isPrimary: formData.isPrimary,
        entityId: formData.entityId || undefined,
        nodeGroupId: formData.nodeGroupId || undefined,
        nodeTypeId: formData.nodeTypeId || undefined,
        parentId: formData.parentId || undefined,
        image: formData.image || undefined,
        imageAltText: formData.imageAltText || undefined,
        seoTitle: formData.seoTitle || undefined,
        seoDescription: formData.seoDescription || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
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
          <button type="button" className={tabClass('basic')} onClick={() => setActiveTab('basic')}>Basic</button>
          <button type="button" className={tabClass('content')} onClick={() => setActiveTab('content')}>Content</button>
          <button type="button" className={tabClass('seo')} onClick={() => setActiveTab('seo')}>SEO</button>
        </div>
      </div>

      <div className="min-h-[420px]">
      {/* Basic Tab */}
      {activeTab === 'basic' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Name *</label>
              <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className={inputClass} placeholder="Node name" />
            </div>
            <div>
              <label className={labelClass}>Slug <span className="text-gray-400">(optional)</span></label>
              <input type="text" value={formData.slug} onChange={(e) => setFormData({ ...formData, slug: e.target.value })} className={inputClass} placeholder="auto-generated" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Entity</label>
              <select value={formData.entityId} onChange={(e) => setFormData({ ...formData, entityId: e.target.value })} className={inputClass}>
                <option value="">None</option>
                {entities.map((e) => (<option key={e.id} value={e.id}>{e.name}</option>))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Node Group</label>
              <select value={formData.nodeGroupId} onChange={(e) => setFormData({ ...formData, nodeGroupId: e.target.value })} className={inputClass}>
                <option value="">None</option>
                {nodeGroups.map((ng) => (<option key={ng.id} value={ng.id}>{ng.name}</option>))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Node Type</label>
              <select value={formData.nodeTypeId} onChange={(e) => setFormData({ ...formData, nodeTypeId: e.target.value })} className={inputClass}>
                <option value="">None</option>
                {nodeTypes.map((nt) => (<option key={nt.id} value={nt.id}>{nt.label}</option>))}
              </select>
            </div>
          </div>

          <div className="flex gap-6">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isActive} onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-sm text-gray-700">Active</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isMenuItem} onChange={(e) => setFormData({ ...formData, isMenuItem: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-sm text-gray-700">Menu Item</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isPrimary} onChange={(e) => setFormData({ ...formData, isPrimary: e.target.checked })} className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-sm text-gray-700">Primary</span>
            </label>
          </div>
        </div>
      )}

      {/* Content Tab */}
      {activeTab === 'content' && (
        <div className="space-y-4">
          <div>
            <label className={labelClass}>Title</label>
            <input type="text" value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={inputClass} placeholder="Page title" />
          </div>

          <div>
            <label className={labelClass}>Short Description</label>
            <textarea value={formData.shortDescription} onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })} className={inputClass} rows={2} placeholder="Brief description..." />
          </div>

          <div>
            <label className={labelClass}>Description</label>
            <RichTextEditor
              value={formData.descriptionHtml}
              onChange={(html) => setFormData({ ...formData, descriptionHtml: html })}
              minHeight={160}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Image</label>
              <input type="url" value={formData.image} onChange={(e) => setFormData({ ...formData, image: e.target.value })} className={inputClass} placeholder="https://..." />
            </div>
            <div>
              <label className={labelClass}>Image Alt Text</label>
              <input type="text" value={formData.imageAltText} onChange={(e) => setFormData({ ...formData, imageAltText: e.target.value })} className={inputClass} placeholder="Image description" />
            </div>
          </div>
        </div>
      )}

      {/* SEO Tab */}
      {activeTab === 'seo' && (
        <div className="space-y-4">
          <div>
            <label className={labelClass}>SEO Title</label>
            <input type="text" value={formData.seoTitle} onChange={(e) => setFormData({ ...formData, seoTitle: e.target.value })} className={inputClass} placeholder="Search engine title" />
          </div>

          <div>
            <label className={labelClass}>SEO Description</label>
            <textarea value={formData.seoDescription} onChange={(e) => setFormData({ ...formData, seoDescription: e.target.value })} className={inputClass} rows={3} placeholder="Search engine description..." />
          </div>
        </div>
      )}

      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button type="submit" isLoading={isLoading}>{node ? 'Update' : 'Create'}</Button>
      </div>
    </form>
  );
}

