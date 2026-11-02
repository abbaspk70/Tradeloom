'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { entityApi, serviceApi } from '@/lib/api';
import { SearchableSelect } from '@/components/ui';
import type { SearchableSelectOption } from '@/components/ui';
import { EntityPicker } from '@/components/entities/EntityPicker';
import type {
  CreateServiceData,
  CustomField,
  CustomFieldValues,
  Entity,
  PartAvailability,
  Service,
  ServiceTemplate,
  UpdateServiceData,
} from '@/types';
import { fillPlaceholders } from '@tradeloom/contracts';
import { CustomFieldInputs } from '@/components/custom-fields/CustomFieldInputs';
import { customFieldChanges } from '@/components/custom-fields/custom-field-values';
import { CloseIcon } from './icons';
import { PART_AVAILABILITY_OPTIONS, toOptionalInt } from './part-availability';
import { campaignStatus, fromDateTimeLocal, toDateTimeLocal } from './campaign';

interface ServiceFormProps {
  /** The service to edit, or null to create one. Mount with a key per service so the form starts fresh. */
  service: Service | null;
  templates: ServiceTemplate[];
  templateOptions: SearchableSelectOption[];
  // The tenant's custom fields (both those set per service and per template)
  customFields: CustomField[];
  onClose: () => void;
  /** Saved: the caller closes the form and reloads. */
  onSaved: () => void;
  onError: (message: string) => void;
}

function initialFormData(service: Service | null) {
  return {
    name: service?.name ?? '',
    slug: service?.slug ?? '',
    sku: service?.sku || '',
    variantKey: service?.variantKey || '',
    price: service?.price?.toString() || '',
    currency: service?.currency ?? 'SEK',
    seoTitle: service?.seoTitle || '',
    seoDescription: service?.seoDescription || '',
    image: service?.image || '',
    icon: service?.icon || '',
    isActive: service?.isActive ?? true,
    availability: service?.availability ?? ('in_stock' as PartAvailability),
    leadTimeDays: service?.leadTimeDays?.toString() ?? '',
    durationMinutes: service?.durationMinutes?.toString() ?? '',
    campaignPrice: service?.campaignPrice ?? '',
    campaignStartsAt: toDateTimeLocal(service?.campaignStartsAt),
    campaignEndsAt: toDateTimeLocal(service?.campaignEndsAt),
    serviceTemplateId: service?.serviceTemplateId ?? '',
    entityId: service?.entityId ?? '',
    entityVariantId: service?.entityVariantId || '',
  };
}

/** Create/edit modal for one service (basic info, SEO, media). */
export function ServiceForm({ service, templates, templateOptions, customFields, onClose, onSaved, onError }: ServiceFormProps) {
  const { getToken } = useAuth();
  const [activeTab, setActiveTab] = useState<'basic' | 'seo' | 'media'>('basic');
  // The form's entity with its variants (looked up by id when editing)
  const [formEntity, setFormEntity] = useState<Entity | null>(null);
  const [formData, setFormData] = useState(() => initialFormData(service));
  const [customValues, setCustomValues] = useState<CustomFieldValues>(() => service?.customFields ?? {});
  // Template values show as placeholders: the service inherits them unless it sets its own
  const inheritedValues = templates.find((t) => t.id === formData.serviceTemplateId)?.customFields ?? {};

  // Get variant key options from selected template's variant schema
  interface VariantSchemaOption {
    key: string;
    label?: string;
    active?: boolean;
  }

  const variantKeyOptions = useMemo(() => {
    if (!formData.serviceTemplateId) return [];
    const selectedTemplate = templates.find((t) => t.id === formData.serviceTemplateId);
    if (!selectedTemplate?.hasVariants || !selectedTemplate?.variantSchema) return [];

    const schema = selectedTemplate.variantSchema as { options?: VariantSchemaOption[] };
    if (!schema.options || !Array.isArray(schema.options)) return [];

    return schema.options
      .filter((opt) => opt.active !== false)
      .map((opt) => ({ key: opt.key, label: opt.label || opt.key }));
  }, [formData.serviceTemplateId, templates]);

  // Get entity variants filtered by selected entity
  const entityVariantOptions =
    formData.entityId && formEntity?.id === formData.entityId ? (formEntity.variants ?? []) : [];

  // The SEO texts the template generates when this service sets none (warranty and
  // time are filled in by the server, so a preview leaves them as placeholders)
  const selectedTemplate = templates.find((t) => t.id === formData.serviceTemplateId);
  const placeholderValues = {
    service_name: formData.name,
    template_name: selectedTemplate?.name ?? '',
    entity_name: formEntity?.id === formData.entityId ? formEntity.name : '',
    entity_variant_name: entityVariantOptions.find((v) => v.id === formData.entityVariantId)?.name ?? '',
    variant_name: variantKeyOptions.find((o) => o.key === formData.variantKey)?.label ?? '',
    price: formData.price ? Number(formData.price).toLocaleString('sv-SE') : '',
  };
  const generatedSeoTitle = selectedTemplate?.seoTitleTemplate
    ? fillPlaceholders(selectedTemplate.seoTitleTemplate, placeholderValues)
    : '';
  const generatedSeoDescription = selectedTemplate?.seoDescriptionTemplate
    ? fillPlaceholders(selectedTemplate.seoDescriptionTemplate, placeholderValues)
    : '';

  useEffect(() => {
    if (!formData.entityId || formEntity?.id === formData.entityId) return;
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    entityApi
      .getPage(token, { ids: [formData.entityId], limit: 1 })
      .then((result) => {
        if (!cancelled) setFormEntity(result.data[0] ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getToken, formData.entityId, formEntity]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = getToken();
      if (!token) return;

      // An emptied optional field is sent as null so an edit clears it (undefined would keep the old value)
      const data: CreateServiceData | UpdateServiceData = {
        name: formData.name,
        slug: formData.slug || undefined,
        sku: formData.sku || null,
        variantKey: formData.variantKey || null,
        price: formData.price ? parseFloat(formData.price) : null,
        currency: formData.currency,
        seoTitle: formData.seoTitle || null,
        seoDescription: formData.seoDescription || null,
        image: formData.image || null,
        icon: formData.icon || null,
        isActive: formData.isActive,
        serviceTemplateId: formData.serviceTemplateId,
        entityId: formData.entityId,
        entityVariantId: formData.entityVariantId || null,
        availability: formData.availability,
        leadTimeDays: toOptionalInt(formData.leadTimeDays),
        durationMinutes: toOptionalInt(formData.durationMinutes),
        // Without a price there is no campaign, so its dates go too
        campaignPrice: formData.campaignPrice !== '' ? Number(formData.campaignPrice) : null,
        campaignStartsAt: formData.campaignPrice !== '' ? fromDateTimeLocal(formData.campaignStartsAt) : null,
        campaignEndsAt: formData.campaignPrice !== '' ? fromDateTimeLocal(formData.campaignEndsAt) : null,
        customFields: customFieldChanges(customFields, customValues),
      };

      if (service) {
        await serviceApi.update(token, service.id, data);
      } else {
        await serviceApi.create(token, data as CreateServiceData);
      }

      onSaved();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save service');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
          <h2 className="text-xl font-bold text-gray-900">
            {service ? 'Edit Service' : 'Create New Service'}
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 px-6 bg-white">
          {([
            { key: 'basic', label: 'Basic Info', icon: '📋' },
            { key: 'seo', label: 'SEO', icon: '🔍' },
            { key: 'media', label: 'Media', icon: '🖼️' },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-colors ${
                activeTab === tab.key
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              <span className="mr-2">{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6">

          <form onSubmit={handleSubmit}>
            {activeTab === 'basic' && (
              <div className="space-y-5">
                {/* Name and Slug */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      placeholder="Enter service name"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Slug</label>
                    <input
                      type="text"
                      value={formData.slug}
                      onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                      className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      placeholder="Auto-generated if empty"
                    />
                  </div>
                </div>

                {/* Template and Entity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Service Template <span className="text-red-500">*</span>
                    </label>
                    <SearchableSelect
                      options={templateOptions}
                      value={formData.serviceTemplateId}
                      onChange={(value) => setFormData({ ...formData, serviceTemplateId: value })}
                      placeholder="Select template..."
                      searchPlaceholder="Search templates..."
                      emptyMessage="No templates available"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Entity <span className="text-red-500">*</span>
                    </label>
                    <EntityPicker
                      value={formData.entityId}
                      onChange={(entity) => {
                        setFormData({ ...formData, entityId: entity?.id ?? '', entityVariantId: '' });
                        setFormEntity(entity);
                      }}
                      required
                    />
                  </div>
                </div>

                {/* Variant Selection */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Entity Variant</label>
                    <select
                      value={formData.entityVariantId}
                      onChange={(e) => setFormData({ ...formData, entityVariantId: e.target.value })}
                      className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      disabled={!formData.entityId || entityVariantOptions.length === 0}
                    >
                      <option value="">
                        {!formData.entityId
                          ? 'Select an entity first'
                          : entityVariantOptions.length === 0
                            ? 'No variants for this entity'
                            : 'None'}
                      </option>
                      {entityVariantOptions.map((v) => (
                        <option key={v.id} value={v.id}>{v.name}</option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-gray-500">
                      {entityVariantOptions.length > 0
                        ? `${entityVariantOptions.length} variant(s) available`
                        : 'Variants linked to the selected entity'}
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Variant Key</label>
                    {variantKeyOptions.length > 0 ? (
                      <select
                        value={formData.variantKey}
                        onChange={(e) => setFormData({ ...formData, variantKey: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      >
                        <option value="">Select variant key...</option>
                        {variantKeyOptions.map((opt) => (
                          <option key={opt.key} value={opt.key}>{opt.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={formData.variantKey}
                        onChange={(e) => setFormData({ ...formData, variantKey: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm bg-gray-50"
                        placeholder="No variant options available"
                        disabled={!formData.serviceTemplateId}
                      />
                    )}
                    <p className="mt-1 text-xs text-gray-500">
                      {variantKeyOptions.length > 0
                        ? 'Select from template variant options'
                        : formData.serviceTemplateId
                          ? 'Template has no variant options'
                          : 'Select a template first'}
                    </p>
                  </div>
                </div>

                {/* Pricing */}
                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h4 className="text-sm font-medium text-gray-700 mb-3">Pricing</h4>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">SKU</label>
                      <input
                        type="text"
                        value={formData.sku}
                        onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="SKU-001"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Price</label>
                      <input
                        type="number"
                        step="0.01"
                        value={formData.price}
                        onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Currency</label>
                      <input
                        type="text"
                        value={formData.currency}
                        onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Repair details */}
                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h4 className="text-sm font-medium text-gray-700 mb-3">Repair details</h4>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Part availability</label>
                      <select
                        value={formData.availability}
                        onChange={(e) => setFormData({ ...formData, availability: e.target.value as PartAvailability })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      >
                        {PART_AVAILABILITY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </div>
                    {formData.availability === 'order' && (
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Lead time (days)</label>
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={formData.leadTimeDays}
                          onChange={(e) => setFormData({ ...formData, leadTimeDays: e.target.value })}
                          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                          placeholder="3"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Repair time (minutes)</label>
                      <input
                        type="number"
                        min={1}
                        max={43200}
                        value={formData.durationMinutes}
                        onChange={(e) => setFormData({ ...formData, durationMinutes: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="From template"
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    Warranty and the usual repair time come from the template and its part types; set a time here only when this repair differs.
                  </p>
                </div>

                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h4 className="text-sm font-medium text-gray-700 mb-3">
                    Campaign
                    {service && campaignStatus(service) && (
                      <span className="ml-2 text-xs font-normal text-gray-500">
                        ({{ running: 'running now', scheduled: 'not started yet', ended: 'ended' }[campaignStatus(service)!]})
                      </span>
                    )}
                  </h4>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Campaign price</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={formData.campaignPrice}
                        onChange={(e) => setFormData({ ...formData, campaignPrice: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="No campaign"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Starts</label>
                      <input
                        type="datetime-local"
                        value={formData.campaignStartsAt}
                        onChange={(e) => setFormData({ ...formData, campaignStartsAt: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-600 mb-1">Ends</label>
                      <input
                        type="datetime-local"
                        value={formData.campaignEndsAt}
                        onChange={(e) => setFormData({ ...formData, campaignEndsAt: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    The store shows this price, with the normal one struck through, between the dates. No start: from now; no end: until removed.
                  </p>
                </div>

                {customFields.length > 0 && (
                  <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                    <h4 className="text-sm font-medium text-gray-700 mb-1">Custom fields</h4>
                    <p className="text-xs text-gray-500 mb-3">Empty fields use the template&apos;s value</p>
                    <CustomFieldInputs
                      fields={customFields}
                      values={customValues}
                      onChange={setCustomValues}
                      inherited={inheritedValues}
                    />
                  </div>
                )}

                {/* Status Toggle */}
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <div>
                    <label className="text-sm font-medium text-gray-700">Active Status</label>
                    <p className="text-xs text-gray-500">Enable this service for use</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, isActive: !formData.isActive })}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
                      formData.isActive ? 'bg-blue-600' : 'bg-gray-200'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        formData.isActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'seo' && (
              <div className="space-y-5">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <h4 className="text-sm font-medium text-blue-800 mb-1">Search Engine Optimization</h4>
                  <p className="text-xs text-blue-700">Customize how this service appears in search engine results.</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">SEO Title</label>
                  <input
                    type="text"
                    value={formData.seoTitle}
                    onChange={(e) => setFormData({ ...formData, seoTitle: e.target.value })}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                    placeholder={generatedSeoTitle || 'Enter SEO title (50-60 characters recommended)'}
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    {formData.seoTitle.length}/60 characters
                    {generatedSeoTitle && !formData.seoTitle && ' · empty: the template’s title is used'}
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">SEO Description</label>
                  <textarea
                    value={formData.seoDescription}
                    onChange={(e) => setFormData({ ...formData, seoDescription: e.target.value })}
                    rows={4}
                    className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                    placeholder={generatedSeoDescription || 'Enter meta description (150-160 characters recommended)'}
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    {formData.seoDescription.length}/160 characters
                    {generatedSeoDescription && !formData.seoDescription && ' · empty: the template’s description is used'}
                  </p>
                </div>

                {/* SEO Preview */}
                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h4 className="text-xs font-medium text-gray-500 uppercase mb-2">Search Preview</h4>
                  <div className="space-y-1">
                    <p className="text-blue-700 text-lg font-medium truncate">
                      {formData.seoTitle || generatedSeoTitle || formData.name || 'Service Title'}
                    </p>
                    <p className="text-green-700 text-sm">example.com/services/{formData.slug || 'service-slug'}</p>
                    <p className="text-gray-600 text-sm line-clamp-2">
                      {formData.seoDescription || generatedSeoDescription || 'Service description will appear here...'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'media' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Image */}
                  <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                    <label className="block text-sm font-medium text-gray-700 mb-2">Service Image</label>
                    <input
                      type="text"
                      value={formData.image}
                      onChange={(e) => setFormData({ ...formData, image: e.target.value })}
                      className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      placeholder="https://example.com/image.jpg"
                    />
                    <div className="mt-3 flex items-center justify-center h-32 bg-white rounded-lg border-2 border-dashed border-gray-300">
                      {formData.image ? (
                        <img src={formData.image} alt="Preview" className="max-h-28 object-contain" />
                      ) : (
                        <span className="text-gray-400 text-sm">Image preview</span>
                      )}
                    </div>
                  </div>

                  {/* Icon */}
                  <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                    <label className="block text-sm font-medium text-gray-700 mb-2">Service Icon</label>
                    <input
                      type="text"
                      value={formData.icon}
                      onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                      className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      placeholder="https://example.com/icon.svg"
                    />
                    <div className="mt-3 flex items-center justify-center h-32 bg-white rounded-lg border-2 border-dashed border-gray-300">
                      {formData.icon ? (
                        <img src={formData.icon} alt="Icon Preview" className="max-h-16 object-contain" />
                      ) : (
                        <span className="text-gray-400 text-sm">Icon preview</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

          </form>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            className="px-6 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm transition-colors"
          >
            {service ? 'Save Changes' : 'Create Service'}
          </button>
        </div>
      </div>
    </div>
  );
}
