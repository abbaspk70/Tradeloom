'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { entityAttributeApi } from '@/lib/api';
import type { EntityAttribute, AttributeValue, CreateAttributeValueData, UpdateAttributeValueData } from '@/types';
import { PageHeader, Card, Button, Modal } from '@/components/legacy';

interface AttributeValueManagerProps {
  attribute: EntityAttribute;
  onBack: () => void;
}

export function AttributeValueManager({ attribute, onBack }: AttributeValueManagerProps) {
  const t = useTranslations('entityAttributes.valuesScreen');
  const ta = useTranslations('entityAttributes');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
  const [values, setValues] = useState<AttributeValue[]>([]);
  // Loading until the data for this attribute has answered
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const isLoading = loadedFor !== attribute.id;
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingValue, setEditingValue] = useState<AttributeValue | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    value: '',
    label: '',
    meta: '',
  });

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const attributeId = attribute.id;
    // A slow answer for another attribute must not overwrite this one
    let cancelled = false;
    entityAttributeApi
      .getValues(token, attributeId)
      .then((data) => {
        if (!cancelled) setValues(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : t('loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoadedFor(attributeId);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, attribute.id, t]);

  const resetForm = () => {
    setFormData({ value: '', label: '', meta: '' });
  };

  const handleEdit = (val: AttributeValue) => {
    setEditingValue(val);
    setFormData({
      value: val.value,
      label: val.label,
      meta: val.meta ? JSON.stringify(val.meta) : '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    // Typed by hand: a mistake is the user's to fix, not an unhandled error that shows nothing
    let meta: CreateAttributeValueData['meta'];
    try {
      meta = formData.meta ? JSON.parse(formData.meta) : undefined;
    } catch {
      setError(t('metaNotJson', { example: '{"hex": "#000000"}' }));
      return;
    }
    const data: CreateAttributeValueData | UpdateAttributeValueData = {
      value: formData.value,
      label: formData.label,
      meta,
    };

    try {
      setIsSaving(true);
      if (editingValue) {
        const updated = await entityAttributeApi.updateValue(token, attribute.id, editingValue.id, data);
        setValues(values.map((v) => (v.id === updated.id ? updated : v)));
      } else {
        const created = await entityAttributeApi.createValue(token, attribute.id, data as CreateAttributeValueData);
        setValues([created, ...values]);
      }
      setShowForm(false);
      setEditingValue(null);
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
      await entityAttributeApi.deleteValue(token, attribute.id, id);
      setValues(values.filter((v) => v.id !== id));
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

    const currentIds = values.map((v) => v.id);
    const draggedIndex = currentIds.indexOf(draggedId);
    const targetIndex = currentIds.indexOf(targetId);

    const newIds = [...currentIds];
    newIds.splice(draggedIndex, 1);
    newIds.splice(targetIndex, 0, draggedId);

    try {
      await entityAttributeApi.reorderValues(token, attribute.id, newIds);
      const reordered = newIds.map((id) => values.find((v) => v.id === id)!);
      setValues(reordered);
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
        title={t('title', { name: attribute.name })}
        description={`${t('description')} (${ta(`types.${attribute.dataType}`)}${attribute.unit ? `, ${attribute.unit}` : ''})`}
        actions={
          <div className="flex gap-3">
            <Button variant="secondary" onClick={onBack}>{t('back')}</Button>
            <Button onClick={() => { setEditingValue(null); resetForm(); setShowForm(true); }}>{t('add')}</Button>
          </div>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label={tc('dismiss')} onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <Modal isOpen={showForm} onClose={() => { setShowForm(false); setEditingValue(null); resetForm(); }} title={editingValue ? t('edit') : t('create')}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="attribute-value-manager-value" className="block text-sm font-medium text-gray-700 mb-1">{t('value')}</label>
            <input id="attribute-value-manager-value" type="text" value={formData.value} onChange={(e) => setFormData({ ...formData, value: e.target.value })} placeholder={t('valuePlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
            <p className="text-xs text-gray-500 mt-1">{t('valueHint')}</p>
          </div>
          <div>
            <label htmlFor="attribute-value-manager-label" className="block text-sm font-medium text-gray-700 mb-1">{t('label')}</label>
            <input id="attribute-value-manager-label" type="text" value={formData.label} onChange={(e) => setFormData({ ...formData, label: e.target.value })} placeholder={t('labelPlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
            <p className="text-xs text-gray-500 mt-1">{t('labelHint')}</p>
          </div>
          <div>
            <label htmlFor="attribute-value-manager-metadata-optional-json" className="block text-sm font-medium text-gray-700 mb-1">{t('meta')}</label>
            <textarea id="attribute-value-manager-metadata-optional-json" value={formData.meta} onChange={(e) => setFormData({ ...formData, meta: e.target.value })} placeholder='{"hex": "#000000"}' rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono text-sm" />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => { setShowForm(false); setEditingValue(null); resetForm(); }}>{tc('cancel')}</Button>
            <Button type="submit" disabled={isSaving || !formData.value || !formData.label}>{isSaving ? tk('saving') : editingValue ? tk('update') : tk('create')}</Button>
          </div>
        </form>
      </Modal>

      <Card>
        {values.length === 0 ? (
          <div className="text-center py-12 text-gray-500">{t('empty')}</div>
        ) : (
          <div className="divide-y divide-gray-200">
            {values.map((val) => (
              <div key={val.id} draggable onDragStart={(e) => handleDragStart(e, val.id)} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, val.id)} className={`p-4 flex items-center justify-between hover:bg-gray-50 ${draggedId === val.id ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-4">
                  <svg aria-label={tk('dragToReorder')} className="w-5 h-5 text-gray-500 cursor-grab" fill="currentColor" viewBox="0 0 20 20"><path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z" /></svg>
                  <div>
                    <h3 className="font-medium text-gray-900">{val.label}</h3>
                    <p className="text-sm text-gray-500">{val.value}{val.meta ? ` • ${JSON.stringify(val.meta)}` : ''}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={() => handleEdit(val)} className="text-indigo-600 hover:text-indigo-800 text-sm">{tk('edit')}</button>
                  <button onClick={() => handleDelete(val.id)} className="text-red-600 hover:text-red-800 text-sm">{tk('delete')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
