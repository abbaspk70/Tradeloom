'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { entityVariantApi } from '@/lib/api';
import type { EntityVariant, CreateEntityVariantData, UpdateEntityVariantData, Entity } from '@/types';
import { PageHeader, Card, Button, Modal, Pagination } from '@/components/legacy';
import { useEntitySearch } from '@/components/entities/useEntitySearch';

export default function EntityVariantsPage() {
  const t = useTranslations('entityVariants');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
  const [variants, setVariants] = useState<EntityVariant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingVariant, setEditingVariant] = useState<EntityVariant | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);


  // Entities linked to a variant being managed
  const [managingVariant, setManagingVariant] = useState<EntityVariant | null>(null);
  const [linkedEntityIds, setLinkedEntityIds] = useState<Set<string>>(new Set());
  const [isLoadingEntities, setIsLoadingEntities] = useState(false);
  // Entities to link are searched on the server, one page at a time
  const [entitySearch, setEntitySearch] = useState('');
  const {
    entities: entityPage,
    meta: entityPageMeta,
    isLoading: isSearchingEntities,
    setPage: setEntityPage,
  } = useEntitySearch(entitySearch, { enabled: !!managingVariant });

  const [formData, setFormData] = useState({
    name: '',
    slug: '',
  });

  const fetchVariants = useCallback(
    (token: string) =>
      entityVariantApi.getAll(token)
        .then(setVariants)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : t('loadFailed')))
        .finally(() => setIsLoading(false)),
    [t],
  );

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) fetchVariants(token);
  }, [getToken, fetchVariants]);

  const resetForm = () => {
    setFormData({ name: '', slug: '' });
  };

  const handleManageEntities = async (variant: EntityVariant) => {
    const token = getToken();
    if (!token) return;
    setManagingVariant(variant);
    setIsLoadingEntities(true);
    try {
      const linkedEntities = await entityVariantApi.getEntitiesForVariant(token, variant.id);
      setLinkedEntityIds(new Set(linkedEntities.map((e: Entity) => e.id)));
    } catch {
      setLinkedEntityIds(new Set());
    } finally {
      setIsLoadingEntities(false);
    }
  };

  const handleToggleEntityLink = async (entityId: string) => {
    const token = getToken();
    if (!token || !managingVariant) return;
    try {
      if (linkedEntityIds.has(entityId)) {
        await entityVariantApi.unlinkEntity(token, managingVariant.id, entityId);
        setLinkedEntityIds(prev => {
          const newSet = new Set(prev);
          newSet.delete(entityId);
          return newSet;
        });
      } else {
        await entityVariantApi.linkEntity(token, managingVariant.id, entityId);
        setLinkedEntityIds(prev => new Set(prev).add(entityId));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('linkFailed'));
    }
  };

  const handleEdit = (variant: EntityVariant) => {
    setEditingVariant(variant);
    setFormData({
      name: variant.name,
      slug: variant.slug,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    const data: CreateEntityVariantData | UpdateEntityVariantData = {
      name: formData.name,
      slug: formData.slug || undefined,
    };

    try {
      setIsSaving(true);
      if (editingVariant) {
        const updated = await entityVariantApi.update(token, editingVariant.id, data);
        setVariants(variants.map((v) => (v.id === updated.id ? updated : v)));
      } else {
        const created = await entityVariantApi.create(token, data as CreateEntityVariantData);
        setVariants([created, ...variants]);
      }
      setShowForm(false);
      setEditingVariant(null);
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const token = getToken();
    if (!token) return;
    if (!confirm(t('confirmDelete'))) return;
    try {
      await entityVariantApi.delete(token, id);
      setVariants(variants.filter((v) => v.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('deleteFailed'));
    }
  };

  const handleDragStart = (e: React.DragEvent, id: string) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const token = getToken();
    if (!draggedId || draggedId === targetId || !token) return;

    const currentIds = variants.map((v) => v.id);
    const draggedIndex = currentIds.indexOf(draggedId);
    const targetIndex = currentIds.indexOf(targetId);

    const newIds = [...currentIds];
    newIds.splice(draggedIndex, 1);
    newIds.splice(targetIndex, 0, draggedId);

    try {
      await entityVariantApi.reorder(token, newIds);
      const reordered = newIds.map((id) => variants.find((v) => v.id === id)!);
      setVariants(reordered);
    } catch (err) {
      setError(err instanceof Error ? err.message : tk('reorderFailed'));
    }
    setDraggedId(null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <Button onClick={() => { setEditingVariant(null); resetForm(); setShowForm(true); }}>
            {t('add')}
          </Button>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label={tc('dismiss')} onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <Modal isOpen={showForm} onClose={() => { setShowForm(false); setEditingVariant(null); resetForm(); }} title={editingVariant ? t('edit') : t('create')}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="entity-variants-name" className="block text-sm font-medium text-gray-700 mb-1">{tk('nameRequired')}</label>
            <input id="entity-variants-name" type="text" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder={t('namePlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
          </div>
          <div>
            <label htmlFor="entity-variants-slug" className="block text-sm font-medium text-gray-700 mb-1">{tk('slug')}</label>
            <input id="entity-variants-slug" type="text" value={formData.slug} onChange={(e) => setFormData({ ...formData, slug: e.target.value })} placeholder={tk('slugPlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" />
            <p className="text-xs text-gray-500 mt-1">{tk('slugHint')}</p>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => { setShowForm(false); setEditingVariant(null); resetForm(); }}>{tc('cancel')}</Button>
            <Button type="submit" disabled={isSaving || !formData.name}>{isSaving ? tk('saving') : editingVariant ? tk('update') : tk('create')}</Button>
          </div>
        </form>
      </Modal>

      {/* Manage Entities Modal */}
      <Modal
        isOpen={!!managingVariant}
        onClose={() => setManagingVariant(null)}
        title={t('manageTitle', { name: managingVariant?.name || '' })}
      >
        {isLoadingEntities ? (
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{t('chooseEntities')}</p>
            <input
              type="text"
              value={entitySearch}
              onChange={(e) => setEntitySearch(e.target.value)}
              placeholder={t('search')}
              aria-label={t('search')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {!isSearchingEntities && entityPage.length === 0 && (
              <p className="text-gray-500 text-center py-4">
                {entitySearch ? t('noMatches') : t('noEntities')}
              </p>
            )}
            <div className="border border-gray-300 rounded-lg max-h-64 overflow-y-auto divide-y divide-gray-200">
              {entityPage.map((entity) => (
                <label
                  key={entity.id}
                  className="flex items-center gap-3 p-3 hover:bg-gray-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={linkedEntityIds.has(entity.id)}
                    onChange={() => handleToggleEntityLink(entity.id)}
                    className="h-4 w-4 text-indigo-600 border-gray-300 rounded focus:ring-indigo-500"
                  />
                  <div>
                    <span className="text-sm font-medium text-gray-900">{entity.name}</span>
                    <span className="text-xs text-gray-500 ml-2">({entity.slug})</span>
                  </div>
                </label>
              ))}
            </div>
            {entityPageMeta && (
              <Pagination meta={entityPageMeta} onPageChange={setEntityPage} disabled={isSearchingEntities} />
            )}
            <p className="text-sm text-gray-500">{t('linked', { count: linkedEntityIds.size })}</p>
            <div className="flex justify-end pt-2">
              <Button onClick={() => setManagingVariant(null)}>{tk('done')}</Button>
            </div>
          </div>
        )}
      </Modal>

      <Card>
        {variants.length === 0 ? (
          <div className="text-center py-12 text-gray-500">{t('empty')}</div>
        ) : (
          <div className="divide-y divide-gray-200">
            {variants.map((variant) => (
              <div key={variant.id} draggable onDragStart={(e) => handleDragStart(e, variant.id)} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, variant.id)} className={`p-4 flex items-center justify-between hover:bg-gray-50 ${draggedId === variant.id ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-4">
                  <svg aria-label={tk('dragToReorder')} className="w-5 h-5 text-gray-500 cursor-grab" fill="currentColor" viewBox="0 0 20 20"><path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z" /></svg>
                  <div>
                    <h3 className="font-medium text-gray-900">{variant.name}</h3>
                    <p className="text-sm text-gray-500">{tk('slugLine', { slug: variant.slug })}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={() => handleManageEntities(variant)} className="text-green-600 hover:text-green-800 text-sm">{t('entities')}</button>
                  <button onClick={() => handleEdit(variant)} className="text-indigo-600 hover:text-indigo-800 text-sm">{tk('edit')}</button>
                  <button onClick={() => handleDelete(variant.id)} className="text-red-600 hover:text-red-800 text-sm">{tk('delete')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

