'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { entityTypeApi } from '@/lib/api';
import type { EntityType, CreateEntityTypeData, UpdateEntityTypeData } from '@/types';
import { PageHeader, Card, Button, Modal } from '@/components/legacy';

export default function EntityTypesPage() {
  const t = useTranslations('entityTypes');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
  const [types, setTypes] = useState<EntityType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingType, setEditingType] = useState<EntityType | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    key: '',
    label: '',
    description: '',
  });

  const fetchTypes = useCallback(
    (token: string) =>
      entityTypeApi.getAll(token)
        .then(setTypes)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : t('loadFailed')))
        .finally(() => setIsLoading(false)),
    [t],
  );

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) fetchTypes(token);
  }, [getToken, fetchTypes]);

  const resetForm = () => {
    setFormData({ key: '', label: '', description: '' });
  };

  const handleEdit = (type: EntityType) => {
    setEditingType(type);
    setFormData({
      key: type.key,
      label: type.label,
      description: type.description || '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    const data: CreateEntityTypeData | UpdateEntityTypeData = {
      key: formData.key,
      label: formData.label,
      description: formData.description || undefined,
    };

    try {
      setIsSaving(true);
      if (editingType) {
        const updated = await entityTypeApi.update(token, editingType.id, data);
        setTypes(types.map((t) => (t.id === updated.id ? updated : t)));
      } else {
        const created = await entityTypeApi.create(token, data as CreateEntityTypeData);
        setTypes([created, ...types]);
      }
      setShowForm(false);
      setEditingType(null);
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
      await entityTypeApi.delete(token, id);
      setTypes(types.filter((t) => t.id !== id));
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

    const currentIds = types.map((t) => t.id);
    const draggedIndex = currentIds.indexOf(draggedId);
    const targetIndex = currentIds.indexOf(targetId);

    const newIds = [...currentIds];
    newIds.splice(draggedIndex, 1);
    newIds.splice(targetIndex, 0, draggedId);

    try {
      await entityTypeApi.reorder(token, newIds);
      const reordered = newIds.map((id) => types.find((t) => t.id === id)!);
      setTypes(reordered);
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
          <Button onClick={() => { setEditingType(null); resetForm(); setShowForm(true); }}>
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

      <Modal isOpen={showForm} onClose={() => { setShowForm(false); setEditingType(null); resetForm(); }} title={editingType ? t('edit') : t('create')}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="entity-types-key" className="block text-sm font-medium text-gray-700 mb-1">{tk('keyRequired')}</label>
            <input id="entity-types-key" type="text" value={formData.key} onChange={(e) => setFormData({ ...formData, key: e.target.value })} placeholder={t('keyPlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
            <p className="text-xs text-gray-500 mt-1">{tk('keyHint')}</p>
          </div>
          <div>
            <label htmlFor="entity-types-label" className="block text-sm font-medium text-gray-700 mb-1">{tk('labelRequired')}</label>
            <input id="entity-types-label" type="text" value={formData.label} onChange={(e) => setFormData({ ...formData, label: e.target.value })} placeholder={t('labelPlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
          </div>
          <div>
            <label htmlFor="entity-types-description" className="block text-sm font-medium text-gray-700 mb-1">{tk('description')}</label>
            <textarea id="entity-types-description" value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} placeholder={tk('descriptionPlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" rows={2} />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => { setShowForm(false); setEditingType(null); resetForm(); }}>{tc('cancel')}</Button>
            <Button type="submit" disabled={isSaving || !formData.key || !formData.label}>{isSaving ? tk('saving') : editingType ? tk('update') : tk('create')}</Button>
          </div>
        </form>
      </Modal>

      <Card>
        {types.length === 0 ? (
          <div className="text-center py-12 text-gray-500">{t('empty')}</div>
        ) : (
          <div className="divide-y divide-gray-200">
            {types.map((type) => (
              <div key={type.id} draggable onDragStart={(e) => handleDragStart(e, type.id)} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, type.id)} className={`p-4 flex items-center justify-between hover:bg-gray-50 ${draggedId === type.id ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-4">
                  <svg aria-label={tk('dragToReorder')} className="w-5 h-5 text-gray-500 cursor-grab" fill="currentColor" viewBox="0 0 20 20"><path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z" /></svg>
                  <div>
                    <h2 className="font-medium text-gray-900">{type.label}</h2>
                    <p className="text-sm text-gray-500">{tk('keyLine', { key: type.key })}{type.description ? ` • ${type.description}` : ''}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={() => handleEdit(type)} className="text-indigo-600 hover:text-indigo-800 text-sm">{tk('edit')}</button>
                  <button onClick={() => handleDelete(type.id)} className="text-red-600 hover:text-red-800 text-sm">{tk('delete')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

