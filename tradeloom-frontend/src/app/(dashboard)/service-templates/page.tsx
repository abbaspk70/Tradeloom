'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { customFieldApi, serviceTemplateApi } from '@/lib/api';
import { FAQ_MAX, REPAIR_PLACEHOLDERS, fillPlaceholders } from '@tradeloom/contracts';
import type { FaqItem } from '@tradeloom/contracts';
import { RichTextEditor, stripTrailingEmptyBlocks } from '@/components/ui';
import type { CustomField, CustomFieldValues, ServiceTemplate, CreateServiceTemplateData, UpdateServiceTemplateData } from '@/types';
import { CustomFieldInputs } from '@/components/custom-fields/CustomFieldInputs';
import {
  customFieldChanges,
  customFieldColumnKey,
  formatCustomFieldCell,
  parseCustomFieldCell,
} from '@/components/custom-fields/custom-field-values';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { confirmDeleteWithImpact } from '@/lib/delete-confirm';

// Number fields are kept as typed text and converted on save ('' = not set)
interface VariantOption {
  key: string;
  label: string;
  warrantyMonths: string;
  durationMinutes: string;
  description: string;
  position: number;
  active: boolean;
}

interface StoredVariantOption {
  key?: string;
  label?: string;
  warrantyMonths?: number | null;
  durationMinutes?: number | null;
  description?: string | null;
  position?: number;
  active?: boolean;
}

const numberText = (value: number | null | undefined): string => (value == null ? '' : String(value));

const toOptionalInt = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

interface VariantSchema {
  type: string;
  key: string;
  label: string;
  options: VariantOption[];
}

interface DescriptionSchema {
  html_template: string;
  placeholders: string[];
}

interface UiSchema {
  icon: string;
  badge: string;
  color: string;
}

const emptyVariantSchema: VariantSchema = { type: 'enum', key: '', label: '', options: [] };
const emptyDescription: DescriptionSchema = { html_template: '', placeholders: [] };
const emptyUiSchema: UiSchema = { icon: '', badge: '', color: '' };

const parseVariantSchema = (json: string): VariantSchema => {
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === 'object' && parsed.type) {
      return {
        type: parsed.type || 'enum',
        key: parsed.key || '',
        label: parsed.label || '',
        options: Array.isArray(parsed.options) ? parsed.options.map((o: StoredVariantOption, i: number) => ({
          key: o.key || '',
          label: o.label || '',
          warrantyMonths: numberText(o.warrantyMonths),
          durationMinutes: numberText(o.durationMinutes),
          description: o.description ?? '',
          position: o.position ?? i + 1,
          active: o.active ?? true,
        })) : [],
      };
    }
  } catch { /* ignore */ }
  return { ...emptyVariantSchema };
};

const parseDescription = (json: string): DescriptionSchema => {
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === 'object') {
      return {
        html_template: parsed.html_template || '',
        placeholders: Array.isArray(parsed.placeholders) ? parsed.placeholders : [],
      };
    }
  } catch { /* ignore */ }
  return { ...emptyDescription };
};

const parseUiSchema = (json: string): UiSchema => {
  try {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed === 'object') {
      return {
        icon: parsed.icon || '',
        badge: parsed.badge || '',
        color: parsed.color || '',
      };
    }
  } catch { /* ignore */ }
  return { ...emptyUiSchema };
};

// Extract placeholders from HTML template automatically
const extractPlaceholders = (template: string): string[] => {
  const regex = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
  const matches = new Set<string>();
  let match;
  while ((match = regex.exec(template)) !== null) {
    matches.add(match[1]);
  }
  return Array.from(matches);
};

export default function ServiceTemplatesPage() {
  const { getToken } = useAuth();
  const [templates, setTemplates] = useState<ServiceTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ServiceTemplate | null>(null);
  const [formData, setFormData] = useState({
    key: '', slug: '', name: '', isActive: true, isPrimary: false, hasVariants: false,
    warrantyMonths: '', durationMinutes: '', seoTitleTemplate: '', seoDescriptionTemplate: '',
  });
  const [variantSchema, setVariantSchema] = useState<VariantSchema>({ ...emptyVariantSchema });
  const [description, setDescription] = useState<DescriptionSchema>({ ...emptyDescription });
  const [uiSchema, setUiSchema] = useState<UiSchema>({ ...emptyUiSchema });
  const [activeTab, setActiveTab] = useState<'basic' | 'schema' | 'ui'>('basic');
  // The tenant's custom fields that are set on templates, and the form's values
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [customValues, setCustomValues] = useState<CustomFieldValues>({});
  const [faq, setFaq] = useState<FaqItem[]>([]);
  const templateFields = customFields.filter((f) => f.appliesTo === 'serviceTemplate');
  // Placeholder values of an example repair, for the SEO previews
  const exampleValues = {
    template_name: formData.name,
    service_name: `iPhone 15 ${formData.name}`,
    entity_name: 'iPhone 15',
    entity_variant_name: '',
    variant_name: variantSchema.options[0]?.label ?? '',
    price: '1 299',
    warranty: formData.warrantyMonths ? `${formData.warrantyMonths} månaders garanti` : '',
    duration: formData.durationMinutes ? `${formData.durationMinutes} min` : '',
  };

  // Drag and drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const fetchTemplates = useCallback(
    (token: string) =>
      serviceTemplateApi
        .getAll(token)
        .then(setTemplates)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load templates'))
        .finally(() => setIsLoading(false)),
    [],
  );

  const loadTemplates = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    setIsLoading(true);
    await fetchTemplates(token);
  }, [getToken, fetchTemplates]);

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) fetchTemplates(token);
  }, [getToken, fetchTemplates]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    customFieldApi
      .getAll(token)
      .then((fields) => { if (!cancelled) setCustomFields(fields); })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load custom fields'); });
    return () => { cancelled = true; };
  }, [getToken]);

  const openCreate = () => {
    setEditingTemplate(null);
    setFormData({
      key: '', slug: '', name: '', isActive: true, isPrimary: false, hasVariants: false,
      warrantyMonths: '', durationMinutes: '', seoTitleTemplate: '', seoDescriptionTemplate: '',
    });
    setVariantSchema({ ...emptyVariantSchema });
    setDescription({ ...emptyDescription });
    setUiSchema({ ...emptyUiSchema });
    setCustomValues({});
    setFaq([]);
    setActiveTab('basic');
    setShowModal(true);
  };

  const openEdit = (t: ServiceTemplate) => {
    setEditingTemplate(t);
    setFormData({
      key: t.key, slug: t.slug, name: t.name, isActive: t.isActive, isPrimary: t.isPrimary, hasVariants: t.hasVariants,
      warrantyMonths: numberText(t.warrantyMonths), durationMinutes: numberText(t.durationMinutes),
      seoTitleTemplate: t.seoTitleTemplate ?? '', seoDescriptionTemplate: t.seoDescriptionTemplate ?? '',
    });
    setVariantSchema(t.variantSchema ? parseVariantSchema(JSON.stringify(t.variantSchema)) : { ...emptyVariantSchema });
    setDescription(parseDescription(JSON.stringify(t.description)));
    setUiSchema(parseUiSchema(JSON.stringify(t.ui)));
    setCustomValues(t.customFields);
    setFaq(t.faq);
    setActiveTab('basic');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;
    try {
      setIsSaving(true);
      // Build variantSchema from structured data - null if hasVariants is false
      const schemaData = formData.hasVariants && variantSchema.key
        ? {
            ...variantSchema,
            options: variantSchema.options.map((o) => ({
              ...o,
              warrantyMonths: toOptionalInt(o.warrantyMonths),
              durationMinutes: toOptionalInt(o.durationMinutes),
              description: o.description.trim() || null,
            })),
          }
        : null;
      // Build description from structured data — strip trailing empty blocks
      const cleanedTemplate = stripTrailingEmptyBlocks(description.html_template);
      const descData = cleanedTemplate ? { ...description, html_template: cleanedTemplate } : {};
      // Build ui from structured data
      const uiData = (uiSchema.icon || uiSchema.badge || uiSchema.color) ? uiSchema : {};
      const payload = {
        key: formData.key, slug: formData.slug || undefined, name: formData.name,
        isActive: formData.isActive, isPrimary: formData.isPrimary, hasVariants: formData.hasVariants,
        description: descData,
        variantSchema: schemaData,
        ui: uiData,
        warrantyMonths: toOptionalInt(formData.warrantyMonths),
        durationMinutes: toOptionalInt(formData.durationMinutes),
        seoTitleTemplate: formData.seoTitleTemplate.trim() || null,
        seoDescriptionTemplate: formData.seoDescriptionTemplate.trim() || null,
        // Rows left empty are dropped
        faq: faq.filter((item) => item.question.trim() && item.answer.trim()),
        customFields: customFieldChanges(templateFields, customValues),
      };
      if (editingTemplate) {
        await serviceTemplateApi.update(token, editingTemplate.id, payload as UpdateServiceTemplateData);
      } else {
        await serviceTemplateApi.create(token, payload as CreateServiceTemplateData);
      }
      setShowModal(false);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save template');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (template: { id: string; name: string }) => {
    const token = getToken();
    if (!token) return;
    try {
      const confirmed = confirmDeleteWithImpact(
        template.name,
        await serviceTemplateApi.deleteImpact(token, template.id),
      );
      if (!confirmed) return;
      await serviceTemplateApi.delete(token, template.id, confirmed);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    }
  };

  const handleExport = () => {
    const headers = [
      'key', 'slug', 'name', 'isActive', 'isPrimary', 'description', 'variantSchema', 'ui', 'warrantyMonths', 'durationMinutes', 'seoTitleTemplate', 'seoDescriptionTemplate', 'faq',
      ...templateFields.map(customFieldColumnKey),
    ];
    const rows = templates.map(t => [
      t.key, t.slug, t.name, String(t.isActive), String(t.isPrimary),
      JSON.stringify(t.description), JSON.stringify(t.variantSchema), JSON.stringify(t.ui),
      numberText(t.warrantyMonths), numberText(t.durationMinutes), t.seoTitleTemplate ?? '', t.seoDescriptionTemplate ?? '', JSON.stringify(t.faq),
      ...templateFields.map((f) => formatCustomFieldCell(t.customFields[f.key])),
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'service-templates.csv';
    link.click();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const token = getToken();
    if (!token) return;
    const text = await file.text();
    const lines = text.split('\n').filter(l => l.trim());
    if (lines.length < 2) { setError('CSV needs header and data'); return; }
    const headers = lines[0].split(',').map(h => h.replace(/^"|"$/g, '').trim());
    const keyIdx = headers.indexOf('key'), nameIdx = headers.indexOf('name');
    if (keyIdx === -1 || nameIdx === -1) { setError('CSV needs key and name columns'); return; }
    const slugIdx = headers.indexOf('slug'), activeIdx = headers.indexOf('isActive'), primaryIdx = headers.indexOf('isPrimary');
    const descIdx = headers.indexOf('description'), schemaIdx = headers.indexOf('variantSchema'), uiIdx = headers.indexOf('ui');
    const warrantyIdx = headers.indexOf('warrantyMonths'), durationIdx = headers.indexOf('durationMinutes');
    const seoTitleIdx = headers.indexOf('seoTitleTemplate'), seoDescriptionIdx = headers.indexOf('seoDescriptionTemplate');
    const faqIdx = headers.indexOf('faq');
    // Custom field columns in the file; the others keep their stored values
    const customColumns = templateFields
      .map((field) => ({ field, index: headers.indexOf(customFieldColumnKey(field)) }))
      .filter((column) => column.index >= 0);
    const toImport = [];
    for (let i = 1; i < lines.length; i++) {
      const vals = lines[i].match(/("([^"]|"")*"|[^,]*)/g)?.map(v => v.replace(/^"|"$/g, '').replace(/""/g, '"').trim()) || [];
      if (!vals[keyIdx] || !vals[nameIdx]) continue;
      let customValues;
      let faqCell: FaqItem[] | undefined;
      try {
        // A JSON list of { question, answer }; the server checks each item
        faqCell = faqIdx >= 0 && vals[faqIdx] ? (JSON.parse(vals[faqIdx]) as FaqItem[]) : undefined;
        customValues = customColumns.length
          ? Object.fromEntries(customColumns.map(({ field, index }) => [field.key, parseCustomFieldCell(field, vals[index] ?? '')]))
          : undefined;
      } catch (err) {
        setError(`Row ${i + 1}: ${err instanceof Error ? err.message : 'unreadable cell'}`);
        e.target.value = '';
        return;
      }
      toImport.push({
        key: vals[keyIdx], name: vals[nameIdx], slug: slugIdx >= 0 ? vals[slugIdx] : undefined,
        isActive: activeIdx >= 0 ? vals[activeIdx] !== 'false' : true,
        isPrimary: primaryIdx >= 0 ? vals[primaryIdx] === 'true' : false,
        description: descIdx >= 0 ? vals[descIdx] : undefined,
        variantSchema: schemaIdx >= 0 ? vals[schemaIdx] : undefined,
        ui: uiIdx >= 0 ? vals[uiIdx] : undefined,
        // A file without the column keeps the stored value; an empty cell clears it
        warrantyMonths: warrantyIdx >= 0 ? toOptionalInt(vals[warrantyIdx]) : undefined,
        durationMinutes: durationIdx >= 0 ? toOptionalInt(vals[durationIdx]) : undefined,
        seoTitleTemplate: seoTitleIdx >= 0 ? vals[seoTitleIdx] || null : undefined,
        seoDescriptionTemplate: seoDescriptionIdx >= 0 ? vals[seoDescriptionIdx] || null : undefined,
        faq: faqCell,
        customFields: customValues,
      });
    }
    if (!toImport.length) { setError('No valid templates in CSV'); return; }
    try {
      setIsSaving(true);
      const result = await serviceTemplateApi.bulkImport(token, toImport);
      alert(`Import: ${result.created} created, ${result.updated} updated${result.errors.length ? '\nErrors:\n' + result.errors.join('\n') : ''}`);
      await loadTemplates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setIsSaving(false);
      e.target.value = '';
    }
  };

  // Drag and drop handlers for reordering
  const handleDragStart = (e: React.DragEvent, templateId: string) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', templateId);
    setDraggedId(templateId);
  };

  const handleDragOver = (e: React.DragEvent, templateId: string) => {
    e.preventDefault();
    if (draggedId && draggedId !== templateId) {
      setDragOverId(templateId);
    }
  };

  const handleDragLeave = () => {
    setDragOverId(null);
  };

  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }

    const token = getToken();
    if (!token) return;

    // Calculate new order
    const currentIds = templates.map(t => t.id);
    const draggedIndex = currentIds.indexOf(draggedId);
    const targetIndex = currentIds.indexOf(targetId);

    if (draggedIndex === -1 || targetIndex === -1) return;

    // Remove dragged item and insert at new position
    const newIds = currentIds.filter(id => id !== draggedId);
    newIds.splice(targetIndex, 0, draggedId);

    // Optimistically update UI
    const newTemplates = newIds.map(id => templates.find(t => t.id === id)!);
    setTemplates(newTemplates);
    setDraggedId(null);
    setDragOverId(null);

    // Call API to persist
    try {
      await serviceTemplateApi.reorder(token, newIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder');
      await loadTemplates(); // Revert on error
    }
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  if (isLoading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>;

  return (
    <div className="space-y-6">
      <PageHeader title="Service Templates" description="Manage service templates with schemas and UI configurations" actions={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExport}>Export CSV</Button>
          <label className="inline-flex items-center px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 cursor-pointer">
            Import CSV<input type="file" accept=".csv" onChange={handleImport} className="hidden" />
          </label>
          <Button onClick={openCreate}>Add Template</Button>
        </div>
      } />
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">{error}<button onClick={() => setError(null)} className="ml-2">×</button></div>}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="w-10 px-2 py-3"></th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Name</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Key</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Slug</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {templates.map(t => (
              <tr
                key={t.id}
                draggable
                onDragStart={(e) => handleDragStart(e, t.id)}
                onDragOver={(e) => handleDragOver(e, t.id)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, t.id)}
                onDragEnd={handleDragEnd}
                className={`hover:bg-gray-50 transition-colors ${
                  draggedId === t.id ? 'opacity-50' : ''
                } ${dragOverId === t.id ? 'bg-indigo-50 border-t-2 border-indigo-400' : ''}`}
              >
                <td className="w-10 px-2 py-4 cursor-grab active:cursor-grabbing">
                  <svg className="w-5 h-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                  </svg>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="font-medium text-gray-900">{t.name}</div>
                  {t.isPrimary && <span className="text-xs bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded">Primary</span>}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 font-mono">{t.key}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{t.slug}</td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`text-xs px-2 py-1 rounded ${t.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{t.isActive ? 'Active' : 'Inactive'}</span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  <button onClick={() => openEdit(t)} className="text-indigo-600 hover:text-indigo-900 mr-4">Edit</button>
                  <button onClick={() => handleDelete(t)} className="text-red-600 hover:text-red-900">Delete</button>
                </td>
              </tr>
            ))}
            {templates.length === 0 && <tr><td colSpan={6} className="px-6 py-8 text-center text-gray-500">No templates yet</td></tr>}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b"><h2 className="text-xl font-semibold">{editingTemplate ? 'Edit Template' : 'Create Template'}</h2></div>
            <form onSubmit={handleSubmit}>
              <div className="border-b">
                <nav className="flex -mb-px">
                  {(['basic', 'schema', 'ui'] as const).map(tab => (
                    <button key={tab} type="button" onClick={() => setActiveTab(tab)}
                      className={`px-6 py-3 text-sm font-medium ${activeTab === tab ? 'border-b-2 border-indigo-500 text-indigo-600' : 'text-gray-500 hover:text-gray-700'}`}>
                      {tab === 'basic' ? '📋 Basic' : tab === 'schema' ? '📐 Schema' : '🎨 UI & Meta'}
                    </button>
                  ))}
                </nav>
              </div>
              <div className="p-6 space-y-4 min-h-[460px]">
                {activeTab === 'basic' && <>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label className="block text-sm font-medium text-gray-700 mb-1">Key *</label>
                      <input type="text" value={formData.key} onChange={e => setFormData({ ...formData, key: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" required /></div>
                    <div><label className="block text-sm font-medium text-gray-700 mb-1">Slug</label>
                      <input type="text" value={formData.slug} onChange={e => setFormData({ ...formData, slug: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="Auto-generated" /></div>
                  </div>
                  <div><label className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                    <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" required /></div>
                  <div className="flex gap-6">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={formData.isActive} onChange={e => setFormData({ ...formData, isActive: e.target.checked })} className="rounded" /> Active</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={formData.isPrimary} onChange={e => setFormData({ ...formData, isPrimary: e.target.checked })} className="rounded" /> Primary</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={formData.hasVariants} onChange={e => setFormData({ ...formData, hasVariants: e.target.checked })} className="rounded" /> Has Variants</label>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label className="block text-sm font-medium text-gray-700 mb-1">Warranty (months)</label>
                      <input type="number" min={0} max={120} value={formData.warrantyMonths} onChange={e => setFormData({ ...formData, warrantyMonths: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="12" />
                      <p className="mt-1 text-xs text-gray-500">Used when the part type sets none</p></div>
                    <div><label className="block text-sm font-medium text-gray-700 mb-1">Usual repair time (minutes)</label>
                      <input type="number" min={1} max={43200} value={formData.durationMinutes} onChange={e => setFormData({ ...formData, durationMinutes: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="30" />
                      <p className="mt-1 text-xs text-gray-500">A part type or a single repair can override it</p></div>
                  </div>
                  <div className="border-t pt-4 space-y-3">
                    <h3 className="text-sm font-semibold text-gray-800">SEO</h3>
                    <p className="text-xs text-gray-500">
                      Used by every repair of this type that has no SEO text of its own. Placeholders:{' '}
                      {Object.keys(REPAIR_PLACEHOLDERS).map((name) => (
                        <code key={name} title={REPAIR_PLACEHOLDERS[name as keyof typeof REPAIR_PLACEHOLDERS]} className="mx-0.5 px-1 bg-gray-100 rounded">{`{${name}}`}</code>
                      ))}
                    </p>
                    <div><label className="block text-sm font-medium text-gray-700 mb-1">SEO title</label>
                      <input type="text" maxLength={500} value={formData.seoTitleTemplate} onChange={e => setFormData({ ...formData, seoTitleTemplate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="{template_name} {entity_name} – {price} kr" />
                      {formData.seoTitleTemplate && <p className="mt-1 text-xs text-gray-500">Example: {fillPlaceholders(formData.seoTitleTemplate, exampleValues)}</p>}</div>
                    <div><label className="block text-sm font-medium text-gray-700 mb-1">SEO description</label>
                      <textarea maxLength={500} value={formData.seoDescriptionTemplate} onChange={e => setFormData({ ...formData, seoDescriptionTemplate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" rows={2} placeholder="Laga din {entity_name}: {template_name} med {warranty}." />
                      {formData.seoDescriptionTemplate && <p className="mt-1 text-xs text-gray-500">Example: {fillPlaceholders(formData.seoDescriptionTemplate, exampleValues)}</p>}</div>
                  </div>
                  <div className="border-t pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-800">FAQ</h3>
                      <button type="button" disabled={faq.length >= FAQ_MAX} onClick={() => setFaq([...faq, { question: '', answer: '' }])} className="text-sm text-indigo-600 hover:text-indigo-800 disabled:text-gray-400">+ Add question</button>
                    </div>
                    <p className="text-xs text-gray-500">Shown on every repair of this type. Answers can use simple HTML; both can use the placeholders above.</p>
                    {faq.map((item, idx) => (
                      <div key={idx} className="border border-gray-200 rounded-lg p-3 space-y-2 bg-gray-50">
                        <div className="flex gap-2">
                          <input type="text" maxLength={500} value={item.question} onChange={e => setFaq(faq.map((q, i) => (i === idx ? { ...q, question: e.target.value } : q)))} className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="Question, e.g. Hur lång tid tar ett skärmbyte på {entity_name}?" />
                          <button type="button" title="Move up" disabled={idx === 0} onClick={() => setFaq(faq.map((q, i) => (i === idx - 1 ? faq[idx] : i === idx ? faq[idx - 1] : q)))} className="px-2 text-gray-500 disabled:text-gray-300">↑</button>
                          <button type="button" title="Move down" disabled={idx === faq.length - 1} onClick={() => setFaq(faq.map((q, i) => (i === idx + 1 ? faq[idx] : i === idx ? faq[idx + 1] : q)))} className="px-2 text-gray-500 disabled:text-gray-300">↓</button>
                          <button type="button" title="Remove" onClick={() => setFaq(faq.filter((_, i) => i !== idx))} className="px-2 text-red-500 hover:text-red-700">×</button>
                        </div>
                        <textarea maxLength={5000} value={item.answer} onChange={e => setFaq(faq.map((q, i) => (i === idx ? { ...q, answer: e.target.value } : q)))} rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="Answer" />
                      </div>
                    ))}
                  </div>
                  {templateFields.length > 0 && (
                    <div className="border-t pt-4">
                      <h3 className="text-sm font-semibold text-gray-800 mb-1">Custom fields</h3>
                      <p className="text-xs text-gray-500 mb-3">Shown on every service of this template unless the service sets its own</p>
                      <CustomFieldInputs fields={templateFields} values={customValues} onChange={setCustomValues} />
                    </div>
                  )}
                </>}
                {activeTab === 'schema' && <>
                  {/* Description Template Editor */}
                  <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                    <h3 className="text-sm font-semibold text-gray-800 mb-3">Description Template</h3>
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">
                          Description Template
                          <span className="text-gray-400 font-normal ml-2">Use {'{placeholder_name}'} for dynamic values</span>
                        </label>
                        <RichTextEditor
                          value={description.html_template}
                          onChange={(html) => {
                            const extracted = extractPlaceholders(html);
                            setDescription({ html_template: html, placeholders: extracted });
                          }}
                          minHeight={100}
                        />
                      </div>
                      {/* Available placeholder variables */}
                      <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <label className="block text-xs font-medium text-gray-600 mb-2">Available Variables</label>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{variant_name}'}</code>
                            <span className="text-gray-400">— Variant option label</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{entity_name}'}</code>
                            <span className="text-gray-400">— Entity name</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{entity_variant_name}'}</code>
                            <span className="text-gray-400">— Entity variant name</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{service_name}'}</code>
                            <span className="text-gray-400">— Service name</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{template_name}'}</code>
                            <span className="text-gray-400">— Template name</span>
                          </div>
                        </div>
                        <p className="text-xs text-gray-400 mt-2 italic">Custom dot-notation paths are also supported (e.g. {'{entity.parent.name}'}).</p>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Detected Placeholders</label>
                        <div className="flex flex-wrap gap-2">
                          {description.placeholders.length > 0 ? (
                            description.placeholders.map((p, i) => (
                              <span key={i} className="inline-flex items-center px-2 py-1 bg-indigo-100 text-indigo-700 text-xs rounded-full font-mono">
                                {'{' + p + '}'}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-gray-400 italic">No placeholders detected. Add {'{placeholder_name}'} in your template.</span>
                          )}
                        </div>
                      </div>
                      {description.html_template && (
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Preview</label>
                          <div className="p-3 bg-white border border-gray-200 rounded-lg text-sm prose prose-sm max-w-none"
                            dangerouslySetInnerHTML={{ __html: description.html_template.replace(/\{([^}]+)\}/g, '<code class="bg-yellow-100 px-1 rounded text-yellow-800">$1</code>') }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Variant Schema Structured Editor - only shown when hasVariants is true */}
                  {formData.hasVariants ? (
                  <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                    <h3 className="text-sm font-semibold text-gray-800 mb-4">Variant Schema</h3>
                    <div className="grid grid-cols-3 gap-4 mb-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Type</label>
                        <select value={variantSchema.type} onChange={e => setVariantSchema({ ...variantSchema, type: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white">
                          <option value="enum">Enum</option>
                          <option value="boolean">Boolean</option>
                          <option value="string">String</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Key</label>
                        <input type="text" value={variantSchema.key} onChange={e => setVariantSchema({ ...variantSchema, key: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="e.g. part_type" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Label</label>
                        <input type="text" value={variantSchema.label} onChange={e => setVariantSchema({ ...variantSchema, label: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="e.g. Skärmtyp" />
                      </div>
                    </div>

                    {variantSchema.type === 'enum' && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-xs font-medium text-gray-600">Options</label>
                          <button type="button" onClick={() => setVariantSchema({
                            ...variantSchema,
                            options: [...variantSchema.options, { key: '', label: '', warrantyMonths: '', durationMinutes: '', description: '', position: variantSchema.options.length + 1, active: true }]
                          })} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">+ Add Option</button>
                        </div>
                        {variantSchema.options.length === 0 ? (
                          <p className="text-xs text-gray-400 italic py-2">No options yet. Click &quot;Add Option&quot; to create one.</p>
                        ) : (
                          <div className="space-y-2">
                            <div className="grid grid-cols-12 gap-2 text-xs font-medium text-gray-500 px-1">
                              <div className="col-span-2">Key</div>
                              <div className="col-span-2">Label</div>
                              <div className="col-span-2">Warranty (months)</div>
                              <div className="col-span-2">Time (min)</div>
                              <div className="col-span-1">Pos</div>
                              <div className="col-span-2">Active</div>
                              <div className="col-span-1"></div>
                            </div>
                            {variantSchema.options.map((opt, idx) => (
                              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-gray-200">
                                <input type="text" value={opt.key} onChange={e => {
                                  const newOpts = [...variantSchema.options];
                                  newOpts[idx] = { ...newOpts[idx], key: e.target.value };
                                  setVariantSchema({ ...variantSchema, options: newOpts });
                                }} className="col-span-2 px-2 py-1 border border-gray-300 rounded text-sm" placeholder="original" />
                                <input type="text" value={opt.label} onChange={e => {
                                  const newOpts = [...variantSchema.options];
                                  newOpts[idx] = { ...newOpts[idx], label: e.target.value };
                                  setVariantSchema({ ...variantSchema, options: newOpts });
                                }} className="col-span-2 px-2 py-1 border border-gray-300 rounded text-sm" placeholder="Original" />
                                <input type="number" min={0} max={120} value={opt.warrantyMonths} onChange={e => {
                                  const newOpts = [...variantSchema.options];
                                  newOpts[idx] = { ...newOpts[idx], warrantyMonths: e.target.value };
                                  setVariantSchema({ ...variantSchema, options: newOpts });
                                }} className="col-span-2 px-2 py-1 border border-gray-300 rounded text-sm" placeholder="12" />
                                <input type="number" min={1} max={43200} value={opt.durationMinutes} onChange={e => {
                                  const newOpts = [...variantSchema.options];
                                  newOpts[idx] = { ...newOpts[idx], durationMinutes: e.target.value };
                                  setVariantSchema({ ...variantSchema, options: newOpts });
                                }} className="col-span-2 px-2 py-1 border border-gray-300 rounded text-sm" placeholder="—" />
                                <input type="number" value={opt.position} onChange={e => {
                                  const newOpts = [...variantSchema.options];
                                  newOpts[idx] = { ...newOpts[idx], position: parseInt(e.target.value) || 0 };
                                  setVariantSchema({ ...variantSchema, options: newOpts });
                                }} className="col-span-1 px-2 py-1 border border-gray-300 rounded text-sm text-center" />
                                <div className="col-span-2 flex justify-center">
                                  <input type="checkbox" checked={opt.active} onChange={e => {
                                    const newOpts = [...variantSchema.options];
                                    newOpts[idx] = { ...newOpts[idx], active: e.target.checked };
                                    setVariantSchema({ ...variantSchema, options: newOpts });
                                  }} className="rounded" />
                                </div>
                                <div className="col-span-1 flex justify-center">
                                  <button type="button" onClick={() => {
                                    const newOpts = variantSchema.options.filter((_, i) => i !== idx);
                                    setVariantSchema({ ...variantSchema, options: newOpts });
                                  }} className="text-red-500 hover:text-red-700 text-lg">×</button>
                                </div>
                                <input type="text" value={opt.description} onChange={e => {
                                  const newOpts = [...variantSchema.options];
                                  newOpts[idx] = { ...newOpts[idx], description: e.target.value };
                                  setVariantSchema({ ...variantSchema, options: newOpts });
                                }} className="col-span-12 px-2 py-1 border border-gray-300 rounded text-sm" placeholder="Description, e.g. Originaldel till {entity_name}" />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  ) : (
                    <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                      <p className="text-sm text-gray-500 italic">Enable &quot;Has Variants&quot; in the Basic tab to configure variant schema.</p>
                    </div>
                  )}
                </>}
                {activeTab === 'ui' && <>
                  {/* UI Configuration Structured Editor */}
                  <div className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                    <h3 className="text-sm font-semibold text-gray-800 mb-4">UI Configuration</h3>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Icon URL</label>
                        <input
                          type="text"
                          value={uiSchema.icon}
                          onChange={e => setUiSchema({ ...uiSchema, icon: e.target.value })}
                          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                          placeholder="https://cdn.../ScreenReplacementIcon.svg"
                        />
                        {uiSchema.icon && (
                          <div className="mt-2 flex items-center gap-2">
                            <span className="text-xs text-gray-500">Preview:</span>
                            <img src={uiSchema.icon} alt="Icon preview" className="w-6 h-6 object-contain" onError={e => (e.currentTarget.style.display = 'none')} />
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Badge Text</label>
                          <input
                            type="text"
                            value={uiSchema.badge}
                            onChange={e => setUiSchema({ ...uiSchema, badge: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                            placeholder="Populär"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Color</label>
                          <div className="flex gap-2">
                            <input
                              type="color"
                              value={uiSchema.color || '#000000'}
                              onChange={e => setUiSchema({ ...uiSchema, color: e.target.value })}
                              className="w-10 h-10 p-1 border border-gray-300 rounded-lg cursor-pointer"
                            />
                            <input
                              type="text"
                              value={uiSchema.color}
                              onChange={e => setUiSchema({ ...uiSchema, color: e.target.value })}
                              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm font-mono"
                              placeholder="#ff6600"
                            />
                          </div>
                        </div>
                      </div>
                      {(uiSchema.badge || uiSchema.color) && (
                        <div>
                          <label className="block text-xs font-medium text-gray-600 mb-1">Badge Preview</label>
                          <span
                            className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium text-white"
                            style={{ backgroundColor: uiSchema.color || '#6366f1' }}
                          >
                            {uiSchema.badge || 'Badge'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </>}
              </div>
              <div className="p-6 border-t flex justify-end gap-3">
                <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
                <Button type="submit" isLoading={isSaving}>{editingTemplate ? 'Update' : 'Create'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

