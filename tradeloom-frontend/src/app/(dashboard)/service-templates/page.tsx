'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { businessProfileApi, customFieldApi, entityAttributeApi, serviceTemplateApi } from '@/lib/api';
import {
  DEFAULT_SERVICE_NAME_PATTERN,
  REPAIR_PLACEHOLDERS,
  SERVICE_NAME_PLACEHOLDERS,
  attributePlaceholder,
  fillPlaceholders,
  placeholdersIn,
  serviceName,
  unknownRepairPlaceholders,
} from '@tradeloom/contracts';
import type { FaqItem } from '@tradeloom/contracts';
import { FaqEditor, RichTextEditor, stripTrailingEmptyBlocks } from '@/components/ui';
import type { CustomField, CustomFieldValues, EntityAttribute, ServiceTemplate, CreateServiceTemplateData, UpdateServiceTemplateData } from '@/types';
import { CustomFieldInputs } from '@/components/custom-fields/CustomFieldInputs';
import { customFieldChanges } from '@/components/custom-fields/custom-field-values';
import { PageHeader } from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/Button';
import { useConfirmDeleteWithImpact } from '@/lib/delete-confirm';
import {
  ServiceOptionsEditor,
  newTypeOptions,
  toOptionInputs,
  toOptionRows,
} from '@/components/services/ServiceOptionsEditor';
import type { OptionRow } from '@/components/services/ServiceOptionsEditor';
import { RenameServicesModal } from '@/components/services/RenameServicesModal';
import { parseServiceTemplateCSV, serviceTemplatesCSV } from '@/components/services/service-template-csv';
import { spreadsheetRows } from '@/components/import-export/parse-csv-file';
import { downloadCSV } from '@/lib/csv';
import { safeHtml } from '@/lib/safe-html';
import { useEscapeKey } from '@/components/ui/use-escape-key';

// Number fields are kept as typed text and converted on save ('' = not set)
const numberText = (value: number | null | undefined): string => (value == null ? '' : String(value));

const toOptionalInt = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

interface DescriptionSchema {
  html_template: string;
  placeholders: string[];
}

const emptyDescription: DescriptionSchema = { html_template: '', placeholders: [] };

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


export default function ServiceTemplatesPage() {
  const confirmDeleteWithImpact = useConfirmDeleteWithImpact();
  const { getToken } = useAuth();
  const [templates, setTemplates] = useState<ServiceTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  useEscapeKey(showModal, () => setShowModal(false));
  const [editingTemplate, setEditingTemplate] = useState<ServiceTemplate | null>(null);
  const [formData, setFormData] = useState({
    key: '', slug: '', name: '', isActive: true, iconUrl: '', namePattern: '',
    warrantyMonths: '', durationMinutes: '', durationMaxMinutes: '', seoTitleTemplate: '', seoDescriptionTemplate: '',
  });
  // The type whose services the rename dialog is open for
  const [renaming, setRenaming] = useState<ServiceTemplate | null>(null);
  const [options, setOptions] = useState<OptionRow[]>(newTypeOptions);
  const [optionsLabel, setOptionsLabel] = useState('');
  const [description, setDescription] = useState<DescriptionSchema>({ ...emptyDescription });
  const [activeTab, setActiveTab] = useState<'basic' | 'schema'>('basic');
  // The tenant's custom fields that are set on templates, and the form's values
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  // The shop's attributes, for the {attribute.<key>} placeholders
  const [attributes, setAttributes] = useState<EntityAttribute[]>([]);
  const [customValues, setCustomValues] = useState<CustomFieldValues>({});
  const [faq, setFaq] = useState<FaqItem[]>([]);
  const templateFields = customFields.filter((f) => f.appliesTo === 'serviceTemplate');
  // Placeholder values of an example repair, for the SEO previews
  const exampleValues = {
    template_name: formData.name,
    service_name: `iPhone 15 ${formData.name}`,
    entity_name: 'iPhone 15',
    entity_variant_name: '',
    variant_name: options[0]?.label ?? '',
    price: '1 299',
    price_from: 'från 799 kr',
    booking_url: 'https://…/boka',
    warranty: formData.warrantyMonths ? `${formData.warrantyMonths} månaders garanti` : '',
    duration: formData.durationMinutes
      ? `${formData.durationMinutes}${formData.durationMaxMinutes ? `–${formData.durationMaxMinutes}` : ''} min`
      : '',
    // Each attribute's first value as the example device's (a device without one gets '')
    ...Object.fromEntries(
      attributes.map((attribute) => [attributePlaceholder(attribute.key), attribute.values?.[0]?.label ?? '']),
    ),
  };
  const attributeKeys = attributes.map((attribute) => attribute.key);
  const unknownIn = (text: string) => unknownRepairPlaceholders(text, attributeKeys);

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
    entityAttributeApi
      .getAll(token)
      .then((rows) => { if (!cancelled) setAttributes(rows); })
      .catch((err: unknown) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load attributes'); });
    return () => { cancelled = true; };
  }, [getToken]);

  const openCreate = () => {
    setEditingTemplate(null);
    setFormData({
      key: '', slug: '', name: '', isActive: true, iconUrl: '', namePattern: '',
      warrantyMonths: '', durationMinutes: '', durationMaxMinutes: '', seoTitleTemplate: '', seoDescriptionTemplate: '',
    });
    setOptions(newTypeOptions());
    setOptionsLabel('');
    setDescription({ ...emptyDescription });
    setCustomValues({});
    setFaq([]);
    setActiveTab('basic');
    setShowModal(true);
  };

  const openEdit = (t: ServiceTemplate) => {
    setEditingTemplate(t);
    setFormData({
      key: t.key, slug: t.slug, name: t.name, isActive: t.isActive, iconUrl: t.iconUrl ?? '', namePattern: t.namePattern ?? '',
      warrantyMonths: numberText(t.warrantyMonths), durationMinutes: numberText(t.durationMinutes),
      durationMaxMinutes: numberText(t.durationMaxMinutes),
      seoTitleTemplate: t.seoTitleTemplate ?? '', seoDescriptionTemplate: t.seoDescriptionTemplate ?? '',
    });
    setOptions(toOptionRows(t.options));
    setOptionsLabel(t.optionsLabel ?? '');
    setDescription(parseDescription(JSON.stringify(t.description)));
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
      // Build description from structured data — strip trailing empty blocks
      const cleanedTemplate = stripTrailingEmptyBlocks(description.html_template);
      const descData = cleanedTemplate ? { ...description, html_template: cleanedTemplate } : {};
      const payload = {
        key: formData.key, slug: formData.slug || undefined, name: formData.name,
        isActive: formData.isActive,
        iconUrl: formData.iconUrl.trim() || null,
        description: descData,
        optionsLabel: optionsLabel.trim() || null,
        namePattern: formData.namePattern.trim() || null,
        options: toOptionInputs(options),
        warrantyMonths: toOptionalInt(formData.warrantyMonths),
        durationMinutes: toOptionalInt(formData.durationMinutes),
        durationMaxMinutes: toOptionalInt(formData.durationMaxMinutes),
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
      setError(err instanceof Error ? err.message : 'Failed to save the service type');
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

  const handleExport = async () => {
    const token = getToken();
    if (!token) return;
    const separator = await businessProfileApi.csvSeparator(token);
    downloadCSV(serviceTemplatesCSV(templates, templateFields, separator), 'service-templates.csv');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const token = getToken();
    if (!token) return;
    const text = await file.text();
    let toImport;
    try {
      toImport = parseServiceTemplateCSV(text, templateFields);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unreadable CSV');
      e.target.value = '';
      return;
    }
    if (!toImport.length) { setError('No valid templates in CSV'); return; }
    try {
      setIsSaving(true);
      const result = await serviceTemplateApi.bulkImport(token, toImport);
      alert(`Import: ${result.created} created, ${result.updated} updated${result.errors.length ? '\nErrors:\n' + spreadsheetRows(result.errors).map((e) => `Row ${e.row}: ${e.error}`).join('\n') : ''}`);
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
      <PageHeader title="Service Types" description="What every service of a type shares: options, texts, SEO, FAQ and display" actions={
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleExport}>Export CSV</Button>
          <label className="inline-flex items-center px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 cursor-pointer">
            Import CSV<input type="file" accept=".csv" onChange={handleImport} className="hidden" />
          </label>
          <Button onClick={openCreate}>Add Service Type</Button>
        </div>
      } />
      {error && <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">{error}<button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="ml-2">×</button></div>}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="w-10 px-2 py-3"><span className="sr-only">Order</span></th>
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
                  <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
                  </svg>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="font-medium text-gray-900">{t.name}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 font-mono">{t.key}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{t.slug}</td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className={`text-xs px-2 py-1 rounded ${t.isActive ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>{t.isActive ? 'Active' : 'Inactive'}</span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  <button onClick={() => openEdit(t)} className="text-indigo-600 hover:text-indigo-900 mr-4">Edit</button>
                  <button onClick={() => setRenaming(t)} className="text-indigo-600 hover:text-indigo-900 mr-4">Rename services</button>
                  <button onClick={() => handleDelete(t)} className="text-red-600 hover:text-red-900">Delete</button>
                </td>
              </tr>
            ))}
            {templates.length === 0 && <tr><td colSpan={6} className="px-6 py-8 text-center text-gray-500">No service types yet</td></tr>}
          </tbody>
        </table>
      </div>

      {renaming && (
        <RenameServicesModal
          template={renaming}
          onClose={() => setRenaming(null)}
          onRenamed={(message) => { setRenaming(null); alert(message); }}
        />
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="service-type-dialog-title" className="bg-white rounded-lg shadow-xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b"><h2 id="service-type-dialog-title" className="text-xl font-semibold">{editingTemplate ? 'Edit Service Type' : 'Create Service Type'}</h2></div>
            <form onSubmit={handleSubmit}>
              <div className="border-b">
                <nav className="flex -mb-px">
                  {(['basic', 'schema'] as const).map(tab => (
                    <button key={tab} type="button" onClick={() => setActiveTab(tab)}
                      className={`px-6 py-3 text-sm font-medium ${activeTab === tab ? 'border-b-2 border-indigo-500 text-indigo-600' : 'text-gray-500 hover:text-gray-700'}`}>
                      {tab === 'basic' ? '📋 Basic' : '📐 Content & options'}
                    </button>
                  ))}
                </nav>
              </div>
              <div className="p-6 space-y-4 min-h-[460px]">
                {activeTab === 'basic' && <>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label htmlFor="service-templates-key" className="block text-sm font-medium text-gray-700 mb-1">Key *</label>
                      <input id="service-templates-key" type="text" value={formData.key} onChange={e => setFormData({ ...formData, key: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" required /></div>
                    <div><label htmlFor="service-templates-slug" className="block text-sm font-medium text-gray-700 mb-1">Slug</label>
                      <input id="service-templates-slug" type="text" value={formData.slug} onChange={e => setFormData({ ...formData, slug: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="Auto-generated" /></div>
                  </div>
                  <div><label htmlFor="service-templates-name" className="block text-sm font-medium text-gray-700 mb-1">Name *</label>
                    <input id="service-templates-name" type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" required /></div>
                  <div><label htmlFor="service-templates-service-name-pattern" className="block text-sm font-medium text-gray-700 mb-1">Service name pattern</label>
                    <input id="service-templates-service-name-pattern" type="text" value={formData.namePattern} onChange={e => setFormData({ ...formData, namePattern: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-sm" placeholder={DEFAULT_SERVICE_NAME_PATTERN} />
                    <p className="mt-1 text-xs text-gray-500">
                      E.g. <span className="font-medium text-gray-700">{serviceName(formData.namePattern, { entity_name: 'iPhone 15', entity_variant_name: 'Pro', template_name: formData.name || 'Skärmbyte', variant_name: options.find((o) => o.label)?.label })}</span>
                      {' '}· {SERVICE_NAME_PLACEHOLDERS.map((name) => `{${name}}`).join(' ')} · New services get it; &quot;Rename services&quot; applies it to existing ones.
                    </p></div>
                  <div className="flex gap-6">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={formData.isActive} onChange={e => setFormData({ ...formData, isActive: e.target.checked })} className="rounded" /> Active</label>
                  </div>
                  <div><label htmlFor="service-templates-icon-url" className="block text-sm font-medium text-gray-700 mb-1">Icon URL</label>
                    <div className="flex items-center gap-3">
                      <input id="service-templates-icon-url" type="text" value={formData.iconUrl} onChange={e => setFormData({ ...formData, iconUrl: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="https://cdn.../ScreenReplacementIcon.svg" />
                      {formData.iconUrl && (
                        <img src={formData.iconUrl} alt="Icon preview" className="w-6 h-6 object-contain" onError={e => (e.currentTarget.style.display = 'none')} />
                      )}
                    </div></div>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label htmlFor="service-templates-warranty-months" className="block text-sm font-medium text-gray-700 mb-1">Warranty (months)</label>
                      <input id="service-templates-warranty-months" type="number" min={0} max={120} value={formData.warrantyMonths} onChange={e => setFormData({ ...formData, warrantyMonths: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="12" />
                      <p className="mt-1 text-xs text-gray-500">Used when the part type sets none</p></div>
                    <div><label htmlFor="service-templates-duration" className="block text-sm font-medium text-gray-700 mb-1">Usual repair time (minutes)</label>
                      <div className="flex items-center gap-2">
                        <input id="service-templates-duration" type="number" min={1} max={43200} value={formData.durationMinutes} onChange={e => setFormData({ ...formData, durationMinutes: e.target.value })} className="w-full min-w-0 px-3 py-2 border border-gray-300 rounded-lg" placeholder="30" aria-label="Usual repair time (minutes)" />
                        <span className="text-gray-500">to</span>
                        <input type="number" min={toOptionalInt(formData.durationMinutes) ?? 1} max={43200} value={formData.durationMaxMinutes} onChange={e => setFormData({ ...formData, durationMaxMinutes: e.target.value })} className="w-full min-w-0 px-3 py-2 border border-gray-300 rounded-lg" placeholder="60" aria-label="Usual repair time up to (minutes)" />
                      </div>
                      <p className="mt-1 text-xs text-gray-500">Fill in both for a range (&quot;30–60 min&quot;). A part type or a single repair can override it</p></div>
                  </div>
                  <div className="border-t pt-4 space-y-3">
                    <h3 className="text-sm font-semibold text-gray-800">SEO</h3>
                    <p className="text-xs text-gray-500">
                      Used by every repair of this type that has no SEO text of its own. Placeholders:{' '}
                      {Object.keys(REPAIR_PLACEHOLDERS).map((name) => (
                        <code key={name} title={REPAIR_PLACEHOLDERS[name as keyof typeof REPAIR_PLACEHOLDERS]} className="mx-0.5 px-1 bg-gray-100 text-gray-700 rounded">{`{${name}}`}</code>
                      ))}
                      {attributes.length > 0 && (
                        <>
                          {' '}· the device&apos;s attributes (empty when it has none):{' '}
                          {attributes.map((attribute) => (
                            <code key={attribute.key} title={`${attribute.name}: the device's values, comma-separated`} className="mx-0.5 px-1 bg-gray-100 text-gray-700 rounded">{`{${attributePlaceholder(attribute.key)}}`}</code>
                          ))}
                        </>
                      )}
                    </p>
                    <div><label htmlFor="service-templates-seo-title" className="block text-sm font-medium text-gray-700 mb-1">SEO title</label>
                      <input id="service-templates-seo-title" type="text" maxLength={500} value={formData.seoTitleTemplate} onChange={e => setFormData({ ...formData, seoTitleTemplate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" placeholder="{template_name} {entity_name} – {price} kr" />
                      {formData.seoTitleTemplate && <p className="mt-1 text-xs text-gray-500">Example: {fillPlaceholders(formData.seoTitleTemplate, exampleValues)}</p>}
                      <UnknownPlaceholders names={unknownIn(formData.seoTitleTemplate)} /></div>
                    <div><label htmlFor="service-templates-seo-description" className="block text-sm font-medium text-gray-700 mb-1">SEO description</label>
                      <textarea id="service-templates-seo-description" maxLength={500} value={formData.seoDescriptionTemplate} onChange={e => setFormData({ ...formData, seoDescriptionTemplate: e.target.value })} className="w-full px-3 py-2 border border-gray-300 rounded-lg" rows={2} placeholder="Laga din {entity_name}: {template_name} med {warranty}." />
                      {formData.seoDescriptionTemplate && <p className="mt-1 text-xs text-gray-500">Example: {fillPlaceholders(formData.seoDescriptionTemplate, exampleValues)}</p>}
                      <UnknownPlaceholders names={unknownIn(formData.seoDescriptionTemplate)} /></div>
                  </div>
                  <div className="border-t pt-4">
                    <FaqEditor
                      items={faq}
                      onChange={setFaq}
                      hint="Shown on every repair of this type. Answers can use simple HTML; both can use the placeholders above."
                      questionPlaceholder="Question, e.g. Hur lång tid tar ett skärmbyte på {entity_name}?"
                    />
                  </div>
                  {templateFields.length > 0 && (
                    <div className="border-t pt-4">
                      <h3 className="text-sm font-semibold text-gray-800 mb-1">Custom fields</h3>
                      <p className="text-xs text-gray-500 mb-3">Shown on every service of this type unless the service sets its own</p>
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
                          <span className="text-gray-500 font-normal ml-2">Use {'{placeholder_name}'} for dynamic values</span>
                        </label>
                        <RichTextEditor
                          value={description.html_template}
                          onChange={(html) => {
                            const extracted = placeholdersIn(html);
                            setDescription({ html_template: html, placeholders: extracted });
                          }}
                          minHeight={100}
                        />
                      </div>
                      {/* Available placeholder variables */}
                      <div className="bg-white border border-gray-200 rounded-lg p-3">
                        <p className="block text-xs font-medium text-gray-600 mb-2">Available Variables</p>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{variant_name}'}</code>
                            <span className="text-gray-500">— Variant option label</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{entity_name}'}</code>
                            <span className="text-gray-500">— Entity name</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{entity_variant_name}'}</code>
                            <span className="text-gray-500">— Entity variant name</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{service_name}'}</code>
                            <span className="text-gray-500">— Service name</span>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <code className="text-indigo-600 font-mono whitespace-nowrap">{'{template_name}'}</code>
                            <span className="text-gray-500">— Template name</span>
                          </div>
                          {attributes.map((attribute) => (
                            <div key={attribute.key} className="flex items-baseline gap-1.5">
                              <code className="text-indigo-600 font-mono whitespace-nowrap">{`{${attributePlaceholder(attribute.key)}}`}</code>
                              <span className="text-gray-500">— {attribute.name} (empty when the device has none)</span>
                            </div>
                          ))}
                        </div>
                        <p className="text-xs text-gray-500 mt-2 italic">Custom dot-notation paths are also supported (e.g. {'{entity.parent.name}'}).</p>
                      </div>
                      <div>
                        <p className="block text-xs font-medium text-gray-600 mb-1">Detected Placeholders</p>
                        <div className="flex flex-wrap gap-2">
                          {description.placeholders.length > 0 ? (
                            description.placeholders.map((p, i) => (
                              <span key={i} className="inline-flex items-center px-2 py-1 bg-indigo-100 text-indigo-700 text-xs rounded-full font-mono">
                                {'{' + p + '}'}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-gray-500 italic">No placeholders detected. Add {'{placeholder_name}'} in your template.</span>
                          )}
                        </div>
                      </div>
                      {description.html_template && (
                        <div>
                          <p className="block text-xs font-medium text-gray-600 mb-1">Preview</p>
                          <div className="p-3 bg-white border border-gray-200 rounded-lg text-sm prose prose-sm max-w-none"
                            dangerouslySetInnerHTML={{ __html: safeHtml(description.html_template.replace(/\{([^}]+)\}/g, '<code class="bg-yellow-100 px-1 rounded text-yellow-800">$1</code>')) }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <ServiceOptionsEditor
                    options={options}
                    optionsLabel={optionsLabel}
                    onChange={(rows, label) => { setOptions(rows); setOptionsLabel(label); }}
                  />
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

/** Placeholders a text uses that are filled with nothing: a typo, or an attribute the shop does not have */
function UnknownPlaceholders({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="mt-1 text-xs text-yellow-700">
      ⚠ Unknown {names.length === 1 ? 'placeholder' : 'placeholders'}: {names.map((name) => `{${name}}`).join(', ')}
    </p>
  );
}
