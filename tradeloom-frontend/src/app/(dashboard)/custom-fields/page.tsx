'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { customFieldApi } from '@/lib/api';
import type { CustomField, CustomFieldScope, CustomFieldType } from '@/types';
import { PageHeader, Card, Button, Modal } from '@/components/ui';
import {
  CUSTOM_FIELD_SCOPE_LABELS,
  CUSTOM_FIELD_TYPE_LABELS,
  toCustomFieldKey,
} from '@/components/custom-fields/custom-field-labels';

const emptyForm = {
  label: '',
  key: '',
  appliesTo: 'serviceTemplate' as CustomFieldScope,
  type: 'text' as CustomFieldType,
};

const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500';

export default function CustomFieldsPage() {
  const { getToken } = useAuth();
  const [fields, setFields] = useState<CustomField[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CustomField | null>(null);
  // The key follows the label until it is edited by hand
  const [keyEdited, setKeyEdited] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [formData, setFormData] = useState(emptyForm);

  const fetchFields = useCallback(
    (token: string) =>
      customFieldApi.getAll(token)
        .then(setFields)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load custom fields'))
        .finally(() => setIsLoading(false)),
    [],
  );

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) fetchFields(token);
  }, [getToken, fetchFields]);

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setKeyEdited(false);
    setFormData(emptyForm);
  };

  const openCreate = () => {
    closeForm();
    setShowForm(true);
  };

  const openEdit = (field: CustomField) => {
    setEditing(field);
    setFormData({ label: field.label, key: field.key, appliesTo: field.appliesTo, type: field.type });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    try {
      setIsSaving(true);
      if (editing) {
        const updated = await customFieldApi.update(token, editing.id, { label: formData.label });
        setFields(fields.map((f) => (f.id === updated.id ? updated : f)));
      } else {
        const created = await customFieldApi.create(token, formData);
        setFields([created, ...fields]);
      }
      closeForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom field');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (field: CustomField) => {
    const token = getToken();
    if (!token) return;
    try {
      const usage = await customFieldApi.usage(token, field.id);
      const used = usage.serviceTemplates + usage.services;
      const message = used
        ? `Delete "${field.label}"? Its value is cleared on ${usage.serviceTemplates} service types and ${usage.services} services, and synced pages stop showing it.`
        : `Delete "${field.label}"?`;
      if (!confirm(message)) return;
      await customFieldApi.delete(token, field.id, { cascade: used > 0 });
      setFields(fields.filter((f) => f.id !== field.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete custom field');
    }
  };

  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const token = getToken();
    if (!draggedId || draggedId === targetId || !token) return;
    const ids = fields.map((f) => f.id);
    ids.splice(ids.indexOf(draggedId), 1);
    ids.splice(ids.indexOf(targetId), 0, draggedId);
    try {
      setFields(await customFieldApi.reorder(token, ids));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder');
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
        title="Custom Fields"
        description="Extra data for service types and services, such as symptoms or what is included. Map a field in an integration to show it in the store."
        actions={<Button onClick={openCreate}>Add Custom Field</Button>}
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <Modal isOpen={showForm} onClose={closeForm} title={editing ? 'Edit Custom Field' : 'Create Custom Field'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="custom-fields-label" className="block text-sm font-medium text-gray-700 mb-1">Label *</label>
            <input id="custom-fields-label"
              type="text"
              value={formData.label}
              onChange={(e) => setFormData({
                ...formData,
                label: e.target.value,
                ...(!editing && !keyEdited && { key: toCustomFieldKey(e.target.value) }),
              })}
              placeholder="e.g., Symptoms, What is included"
              className={inputClass}
              required
            />
          </div>
          <div>
            <label htmlFor="custom-fields-key" className="block text-sm font-medium text-gray-700 mb-1">Key *</label>
            <input id="custom-fields-key"
              type="text"
              value={formData.key}
              onChange={(e) => { setKeyEdited(true); setFormData({ ...formData, key: e.target.value }); }}
              placeholder="e.g., symptoms"
              className={`${inputClass} font-mono disabled:bg-gray-100`}
              disabled={!!editing}
              required
            />
            <p className="text-xs text-gray-500 mt-1">Used in mappings and CSV files; fixed once created</p>
          </div>
          <div>
            <label htmlFor="custom-fields-type" className="block text-sm font-medium text-gray-700 mb-1">Type</label>
            <select id="custom-fields-type"
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value as CustomFieldType })}
              className={`${inputClass} disabled:bg-gray-100`}
              disabled={!!editing}
            >
              {Object.entries(CUSTOM_FIELD_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="custom-fields-set-on" className="block text-sm font-medium text-gray-700 mb-1">Set on</label>
            <select id="custom-fields-set-on"
              value={formData.appliesTo}
              onChange={(e) => setFormData({ ...formData, appliesTo: e.target.value as CustomFieldScope })}
              className={`${inputClass} disabled:bg-gray-100`}
              disabled={!!editing}
            >
              {Object.entries(CUSTOM_FIELD_SCOPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            {editing && <p className="text-xs text-gray-500 mt-1">Key, type and where it is set are fixed once created</p>}
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={closeForm}>Cancel</Button>
            <Button type="submit" disabled={isSaving || !formData.label || !formData.key}>
              {isSaving ? 'Saving...' : editing ? 'Update' : 'Create'}
            </Button>
          </div>
        </form>
      </Modal>

      <Card>
        {fields.length === 0 ? (
          <div className="text-center py-12 text-gray-500">No custom fields yet. Add one to give service pages more data.</div>
        ) : (
          <div className="divide-y divide-gray-200">
            {fields.map((field) => (
              <div
                key={field.id}
                draggable
                onDragStart={(e) => { setDraggedId(field.id); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDrop={(e) => handleDrop(e, field.id)}
                className={`p-4 flex items-center justify-between hover:bg-gray-50 ${draggedId === field.id ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-4">
                  <svg className="w-5 h-5 text-gray-400 cursor-grab" fill="currentColor" viewBox="0 0 20 20"><path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z" /></svg>
                  <div>
                    <h3 className="font-medium text-gray-900">{field.label}</h3>
                    <p className="text-sm text-gray-500">
                      <span className="font-mono">{field.key}</span> • {CUSTOM_FIELD_TYPE_LABELS[field.type]} • {CUSTOM_FIELD_SCOPE_LABELS[field.appliesTo]}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={() => openEdit(field)} className="text-indigo-600 hover:text-indigo-800 text-sm">Edit</button>
                  <button onClick={() => handleDelete(field)} className="text-red-600 hover:text-red-800 text-sm">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
