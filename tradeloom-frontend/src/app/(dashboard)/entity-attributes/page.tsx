'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { businessProfileApi, entityAttributeApi } from '@/lib/api';
import type {
  EntityAttribute,
  CreateEntityAttributeData,
  UpdateEntityAttributeData,
  AttributeDataType,
  AttributeImportResult,
} from '@/types';
import { PageHeader, Card, Button, Modal } from '@/components/legacy';
import { AttributeImportModal, AttributeValueManager } from '@/components/entity-attributes';
import { attributesCSV, parseAttributeCSV } from '@/components/entity-attributes/attribute-csv';
import type { ParsedAttributeCSV } from '@/components/entity-attributes/attribute-csv';
import { downloadCSV } from '@/lib/csv';
import { useCsvErrorText } from '@/components/import-export/csv-error-text';
import { ATTRIBUTE_KEY_PATTERN } from '@tradeloom/contracts';

export default function EntityAttributesPage() {
  const t = useTranslations('entityAttributes');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const csvErrorText = useCsvErrorText();
  const { getToken } = useAuth();
  const [attributes, setAttributes] = useState<EntityAttribute[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingAttribute, setEditingAttribute] = useState<EntityAttribute | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [managingValuesFor, setManagingValuesFor] = useState<EntityAttribute | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // The file being imported and the server's plan for it
  const [importFile, setImportFile] = useState<ParsedAttributeCSV | null>(null);
  const [importPlan, setImportPlan] = useState<AttributeImportResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    key: '',
    name: '',
    dataType: 'STRING' as AttributeDataType,
    unit: '',
    isFilterable: true,
    isTradeinKey: false,
    tradeInAsked: false,
    singleValue: false,
  });

  const fetchAttributes = useCallback(
    (token: string) =>
      entityAttributeApi.getAll(token)
        .then(setAttributes)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : t('loadFailed')))
        .finally(() => setIsLoading(false)),
    [t],
  );

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) fetchAttributes(token);
  }, [getToken, fetchAttributes]);

  const resetForm = () => {
    setFormData({
      key: '',
      name: '',
      dataType: 'STRING' as AttributeDataType,
      unit: '',
      isFilterable: true,
      isTradeinKey: false,
      tradeInAsked: false,
      singleValue: false,
    });
  };

  const handleEdit = (attr: EntityAttribute) => {
    setEditingAttribute(attr);
    setFormData({
      key: attr.key,
      name: attr.name,
      dataType: attr.dataType,
      unit: attr.unit || '',
      isFilterable: attr.isFilterable,
      isTradeinKey: attr.isTradeinKey,
      tradeInAsked: attr.tradeInAsked,
      singleValue: attr.singleValue,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    const data: CreateEntityAttributeData | UpdateEntityAttributeData = {
      key: formData.key,
      name: formData.name,
      dataType: formData.dataType,
      unit: formData.unit || undefined,
      isFilterable: formData.isFilterable,
      isTradeinKey: formData.isTradeinKey,
      tradeInAsked: formData.tradeInAsked,
      singleValue: formData.singleValue,
    };

    try {
      setIsSaving(true);
      if (editingAttribute) {
        const updated = await entityAttributeApi.update(token, editingAttribute.id, data);
        setAttributes(attributes.map((a) => (a.id === updated.id ? updated : a)));
      } else {
        const created = await entityAttributeApi.create(token, data as CreateEntityAttributeData);
        setAttributes([created, ...attributes]);
      }
      setShowForm(false);
      setEditingAttribute(null);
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
      await entityAttributeApi.delete(token, id);
      setAttributes(attributes.filter((a) => a.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('deleteFailed'));
    }
  };

  const handleExport = async () => {
    const token = getToken();
    if (!token) return;
    const separator = await businessProfileApi.csvSeparator(token);
    downloadCSV(attributesCSV(attributes, separator), 'entity-attributes.csv');
  };

  // The file is read here and checked by the server (a dry run) before the preview opens
  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const token = getToken();
    if (!file || !token) return;
    setNotice(null);
    try {
      const parsed = parseAttributeCSV(await file.text());
      setIsImporting(true);
      const plan = await entityAttributeApi.import(token, parsed.rows, true);
      setImportFile(parsed);
      setImportPlan(plan);
    } catch (err) {
      setError(csvErrorText(err, t('fileFailed')));
    } finally {
      setIsImporting(false);
    }
  };

  const closeImport = () => {
    setImportFile(null);
    setImportPlan(null);
  };

  const handleImport = async () => {
    const token = getToken();
    if (!token || !importFile) return;
    try {
      setIsImporting(true);
      const result = await entityAttributeApi.import(token, importFile.rows, false);
      if (!result.applied) {
        // Changed since the preview: show the new plan with its errors
        setImportPlan(result);
        return;
      }
      closeImport();
      setNotice(t('imported', { attributes: result.createdAttributes, values: result.createdValues }));
      await fetchAttributes(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('importFailed'));
    } finally {
      setIsImporting(false);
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

    const currentIds = attributes.map((a) => a.id);
    const draggedIndex = currentIds.indexOf(draggedId);
    const targetIndex = currentIds.indexOf(targetId);

    const newIds = [...currentIds];
    newIds.splice(draggedIndex, 1);
    newIds.splice(targetIndex, 0, draggedId);

    try {
      await entityAttributeApi.reorder(token, newIds);
      const reordered = newIds.map((id) => attributes.find((a) => a.id === id)!);
      setAttributes(reordered);
    } catch (err) {
      setError(err instanceof Error ? err.message : tk('reorderFailed'));
    }
    setDraggedId(null);
  };

  if (managingValuesFor) {
    return (
      <AttributeValueManager
        attribute={managingValuesFor}
        onBack={() => setManagingValuesFor(null)}
      />
    );
  }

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
          <div className="flex gap-2">
            <Button variant="secondary" onClick={handleExport} disabled={attributes.length === 0}>
              {t('exportCsv')}
            </Button>
            <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={isImporting}>
              {isImporting && !importPlan ? t('checking') : t('importCsv')}
            </Button>
            <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportFile} />
            <Button onClick={() => { setEditingAttribute(null); resetForm(); setShowForm(true); }}>
              {t('add')}
            </Button>
          </div>
        }
      />

      <AttributeImportModal
        plan={importPlan}
        lines={importFile?.lines ?? []}
        isImporting={isImporting}
        onImport={handleImport}
        onClose={closeImport}
      />

      {notice && (
        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg">
          {notice}
          <button type="button" aria-label={tc('dismiss')} onClick={() => setNotice(null)} className="ml-2 text-green-600 hover:text-green-800">×</button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button type="button" aria-label={tc('dismiss')} onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      <Modal isOpen={showForm} onClose={() => { setShowForm(false); setEditingAttribute(null); resetForm(); }} title={editingAttribute ? t('edit') : t('create')}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="entity-attributes-key" className="block text-sm font-medium text-gray-700 mb-1">{tk('keyRequired')}</label>
              <input id="entity-attributes-key" type="text" value={formData.key} onChange={(e) => setFormData({ ...formData, key: e.target.value })} placeholder={t('keyPlaceholder')} pattern={ATTRIBUTE_KEY_PATTERN.source} title={t('keyPattern')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
              {formData.key && !ATTRIBUTE_KEY_PATTERN.test(formData.key) && (
                <p className="text-xs text-red-600 mt-1">{t('keyPatternExample')}</p>
              )}
              {editingAttribute && formData.key !== editingAttribute.key && (
                <p className="text-xs text-amber-700 mt-1">{t('keyChanged', { key: editingAttribute.key })}</p>
              )}
            </div>
            <div>
              <label htmlFor="entity-attributes-name" className="block text-sm font-medium text-gray-700 mb-1">{tk('nameRequired')}</label>
              <input id="entity-attributes-name" type="text" value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder={t('namePlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="entity-attributes-data-type" className="block text-sm font-medium text-gray-700 mb-1">{t('dataType')}</label>
              <select id="entity-attributes-data-type" value={formData.dataType} onChange={(e) => setFormData({ ...formData, dataType: e.target.value as AttributeDataType })} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500">
                <option value="STRING">{t('types.STRING')}</option>
                <option value="NUMBER">{t('types.NUMBER')}</option>
                <option value="BOOLEAN">{t('types.BOOLEAN')}</option>
                <option value="ENUM">{t('types.ENUM')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="entity-attributes-unit-optional" className="block text-sm font-medium text-gray-700 mb-1">{t('unit')}</label>
              <input id="entity-attributes-unit-optional" type="text" value={formData.unit} onChange={(e) => setFormData({ ...formData, unit: e.target.value })} placeholder={t('unitPlaceholder')} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500" />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isFilterable} onChange={(e) => setFormData({ ...formData, isFilterable: e.target.checked })} className="w-4 h-4 text-indigo-600 rounded" />
              <span className="text-sm">{t('filterable')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.singleValue} onChange={(e) => setFormData({ ...formData, singleValue: e.target.checked })} className="w-4 h-4 text-indigo-600 rounded" />
              <span className="text-sm">{t('singleValue')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.isTradeinKey} onChange={(e) => setFormData({ ...formData, isTradeinKey: e.target.checked })} className="w-4 h-4 text-indigo-600 rounded" />
              <span className="text-sm">{t('tradeInKey')}</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={formData.tradeInAsked} onChange={(e) => setFormData({ ...formData, tradeInAsked: e.target.checked })} className="w-4 h-4 text-indigo-600 rounded" />
              <span className="text-sm">{t('tradeInAsked')}</span>
            </label>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button type="button" variant="secondary" onClick={() => { setShowForm(false); setEditingAttribute(null); resetForm(); }}>{tc('cancel')}</Button>
            <Button type="submit" disabled={isSaving || !ATTRIBUTE_KEY_PATTERN.test(formData.key) || !formData.name}>{isSaving ? tk('saving') : editingAttribute ? tk('update') : tk('create')}</Button>
          </div>
        </form>
      </Modal>

      <Card>
        {attributes.length === 0 ? (
          <div className="text-center py-12 text-gray-500">{t('empty')}</div>
        ) : (
          <div className="divide-y divide-gray-200">
            {attributes.map((attr) => (
              <div key={attr.id} draggable onDragStart={(e) => handleDragStart(e, attr.id)} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, attr.id)} className={`p-4 flex items-center justify-between hover:bg-gray-50 ${draggedId === attr.id ? 'opacity-50' : ''}`}>
                <div className="flex items-center gap-4">
                  <svg aria-label={tk('dragToReorder')} className="w-5 h-5 text-gray-500 cursor-grab" fill="currentColor" viewBox="0 0 20 20"><path d="M7 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 2zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 7 14zm6-8a2 2 0 1 0-.001-4.001A2 2 0 0 0 13 6zm0 2a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 8zm0 6a2 2 0 1 0 .001 4.001A2 2 0 0 0 13 14z" /></svg>
                  <div>
                    <h3 className="font-medium text-gray-900">{attr.name}</h3>
                    <p className="text-sm text-gray-500">{t('line', { key: attr.key, type: t(`types.${attr.dataType}`) })}{attr.unit ? t('unitLine', { unit: attr.unit }) : ''}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {attr.singleValue && <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded">{t('badgeOneValue')}</span>}
                  {attr.isFilterable && <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded">{t('badgeFilterable')}</span>}
                  {attr.isTradeinKey && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded">{t('badgeTradeInPrices')}</span>}
                  {attr.tradeInAsked && !attr.isTradeinKey && <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded">{t('badgeTradeInAsked')}</span>}
                  <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded">{t('valueCount', { count: attr.values?.length || 0 })}</span>
                  <button onClick={() => setManagingValuesFor(attr)} className="text-indigo-600 hover:text-indigo-800 text-sm">{t('values')}</button>
                  <button onClick={() => handleEdit(attr)} className="text-indigo-600 hover:text-indigo-800 text-sm">{tk('edit')}</button>
                  <button onClick={() => handleDelete(attr.id)} className="text-red-600 hover:text-red-800 text-sm">{tk('delete')}</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
