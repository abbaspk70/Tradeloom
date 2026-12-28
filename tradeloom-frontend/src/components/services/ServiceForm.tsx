'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { entityApi, serviceApi } from '@/lib/api';
import { RichTextEditor, SearchableSelect, stripTrailingEmptyBlocks } from '@/components/ui';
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
import { useEscapeKey } from '@/components/ui/use-escape-key';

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
    serviceOptionId: service?.serviceOptionId ?? '',
    price: service?.price?.toString() || '',
    priceIsFrom: service?.priceIsFrom ?? false,
    seoTitle: service?.seoTitle || '',
    seoDescription: service?.seoDescription || '',
    descriptionHtml: service?.descriptionHtml || '',
    isActive: service?.isActive ?? true,
    availability: service?.availability ?? ('in_stock' as PartAvailability),
    leadTimeDays: service?.leadTimeDays?.toString() ?? '',
    durationMinutes: service?.durationMinutes?.toString() ?? '',
    durationMaxMinutes: service?.durationMaxMinutes?.toString() ?? '',
    campaignPrice: service?.campaignPrice ?? '',
    campaignStartsAt: toDateTimeLocal(service?.campaignStartsAt),
    campaignEndsAt: toDateTimeLocal(service?.campaignEndsAt),
    serviceTemplateId: service?.serviceTemplateId ?? '',
    entityId: service?.entityId ?? '',
    entityVariantId: service?.entityVariantId || '',
  };
}

/** A service type's stored description ({ html_template }), '' without one */
function descriptionTemplateOf(description: unknown): string {
  const html = (description as { html_template?: unknown } | null | undefined)?.html_template;
  return typeof html === 'string' ? html : '';
}

/** Create/edit modal for one service (basic info, description, SEO). Its pages show its entity's image. */
export function ServiceForm({ service, templates, templateOptions, customFields, onClose, onSaved, onError }: ServiceFormProps) {
  const { getToken } = useAuth();
  useEscapeKey(true, onClose);
  const [activeTab, setActiveTab] = useState<'basic' | 'description' | 'seo'>('basic');
  // The form's entity with its variants (looked up by id when editing)
  const [formEntity, setFormEntity] = useState<Entity | null>(null);
  const [formData, setFormData] = useState(() => initialFormData(service));
  const [customValues, setCustomValues] = useState<CustomFieldValues>(() => service?.customFields ?? {});
  // Template values show as placeholders: the service inherits them unless it sets its own
  const inheritedValues = templates.find((t) => t.id === formData.serviceTemplateId)?.customFields ?? {};

  // The selected type's named options to choose from (active ones, and the service's
  // own even if deactivated); a type with only its unnamed option has none
  const selectedTemplate = templates.find((t) => t.id === formData.serviceTemplateId);
  const optionChoices = useMemo(
    () =>
      (selectedTemplate?.options ?? []).filter(
        (option) => option.label && (option.isActive || option.id === service?.serviceOptionId),
      ),
    [selectedTemplate, service?.serviceOptionId],
  );

  // Get entity variants filtered by selected entity
  const entityVariantOptions =
    formData.entityId && formEntity?.id === formData.entityId ? (formEntity.variants ?? []) : [];

  // The SEO texts the template generates when this service sets none (warranty, time
  // and price_from are filled in by the server, so a preview leaves them as placeholders)
  const placeholderValues = {
    service_name: formData.name,
    template_name: selectedTemplate?.name ?? '',
    entity_name: formEntity?.id === formData.entityId ? formEntity.name : '',
    entity_variant_name: entityVariantOptions.find((v) => v.id === formData.entityVariantId)?.name ?? '',
    variant_name: optionChoices.find((o) => o.id === formData.serviceOptionId)?.label ?? '',
    // A starting price is "från 1 990", as the server fills it
    price: formData.price
      ? `${formData.priceIsFrom ? 'från ' : ''}${Number(formData.price).toLocaleString('sv-SE')}`
      : '',
  };
  // The type's description, sent while this service has none of its own
  const templateDescription = descriptionTemplateOf(selectedTemplate?.description);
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
        // Left out for a type with one option: the server takes it
        serviceOptionId: formData.serviceOptionId || undefined,
        price: formData.price ? parseFloat(formData.price) : null,
        priceIsFrom: formData.priceIsFrom,
        seoTitle: formData.seoTitle || null,
        seoDescription: formData.seoDescription || null,
        // Empty: the type's description is sent
        descriptionHtml: stripTrailingEmptyBlocks(formData.descriptionHtml) || null,
        isActive: formData.isActive,
        serviceTemplateId: formData.serviceTemplateId,
        entityId: formData.entityId,
        entityVariantId: formData.entityVariantId || null,
        availability: formData.availability,
        leadTimeDays: toOptionalInt(formData.leadTimeDays),
        durationMinutes: toOptionalInt(formData.durationMinutes),
        durationMaxMinutes: toOptionalInt(formData.durationMaxMinutes),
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
      <div role="dialog" aria-modal="true" aria-labelledby="service-form-title" className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
          <h2 id="service-form-title" className="text-xl font-bold text-gray-900">
            {service ? 'Edit Service' : 'Create New Service'}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="p-2 text-gray-500 hover:text-gray-600 hover:bg-gray-200 rounded-lg transition-colors"
          >
            <CloseIcon />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 px-6 bg-white">
          {([
            { key: 'basic', label: 'Basic Info', icon: '📋' },
            { key: 'description', label: 'Description', icon: '📝' },
            { key: 'seo', label: 'SEO', icon: '🔍' },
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
                    <label htmlFor="service-form-name" className="block text-sm font-medium text-gray-700 mb-1">
                      Name <span className="text-red-500">*</span>
                    </label>
                    <input id="service-form-name"
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      placeholder="Enter service name"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="service-form-slug" className="block text-sm font-medium text-gray-700 mb-1">Slug</label>
                    <input id="service-form-slug"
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
                    <label htmlFor="service-form-service-type" className="block text-sm font-medium text-gray-700 mb-1">
                      Service Type <span className="text-red-500">*</span>
                    </label>
                    <SearchableSelect id="service-form-service-type"
                      options={templateOptions}
                      value={formData.serviceTemplateId}
                      onChange={(value) => setFormData({ ...formData, serviceTemplateId: value, serviceOptionId: '' })}
                      placeholder="Select service type..."
                      searchPlaceholder="Search service types..."
                      emptyMessage="No templates available"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="service-form-entity" className="block text-sm font-medium text-gray-700 mb-1">
                      Entity <span className="text-red-500">*</span>
                    </label>
                    <EntityPicker id="service-form-entity"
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
                    <label htmlFor="service-form-entity-variant" className="block text-sm font-medium text-gray-700 mb-1">Entity Variant</label>
                    <select id="service-form-entity-variant"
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
                  {optionChoices.length > 0 && (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        {selectedTemplate?.optionsLabel || 'Option'} *
                      </label>
                      <select
                        value={formData.serviceOptionId}
                        onChange={(e) => setFormData({ ...formData, serviceOptionId: e.target.value })}
                        required
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      >
                        <option value="">Select...</option>
                        {optionChoices.map((option) => (
                          <option key={option.id} value={option.id}>{option.label}</option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-gray-500">The service type&apos;s options</p>
                    </div>
                  )}
                </div>

                {/* Pricing */}
                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h3 className="text-sm font-medium text-gray-700 mb-3">Pricing</h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="service-form-sku" className="block text-xs font-medium text-gray-600 mb-1">SKU</label>
                      <input id="service-form-sku"
                        type="text"
                        value={formData.sku}
                        onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="SKU-001"
                      />
                    </div>
                    <div>
                      <label htmlFor="service-form-price-the-shop-apos-s-currency-settings-" className="block text-xs font-medium text-gray-600 mb-1">Price (the shop&apos;s currency, Settings → Business)</label>
                      <input id="service-form-price-the-shop-apos-s-currency-settings-"
                        type="number"
                        step="0.01"
                        value={formData.price}
                        onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="0.00"
                      />
                      <label className="mt-2 flex items-center gap-2 text-xs text-gray-600">
                        <input
                          type="checkbox"
                          checked={formData.priceIsFrom}
                          onChange={(e) => setFormData({ ...formData, priceIsFrom: e.target.checked })}
                          className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                        />
                        Starting price: the store shows &quot;från&quot; before it
                      </label>
                    </div>
                  </div>
                </div>

                {/* Repair details */}
                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h3 className="text-sm font-medium text-gray-700 mb-3">Repair details</h3>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="service-form-availability" className="block text-xs font-medium text-gray-600 mb-1">Availability</label>
                      <select id="service-form-availability"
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
                        <label htmlFor="service-form-lead-time-days" className="block text-xs font-medium text-gray-600 mb-1">Lead time (days)</label>
                        <input id="service-form-lead-time-days"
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
                      <span id="service-form-repair-time" className="block text-xs font-medium text-gray-600 mb-1">Repair time (minutes), from – to</span>
                      <div role="group" aria-labelledby="service-form-repair-time" className="flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={43200}
                          value={formData.durationMinutes}
                          onChange={(e) => setFormData({ ...formData, durationMinutes: e.target.value })}
                          className="block w-full min-w-0 px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                          placeholder="From template"
                          aria-label="Repair time (minutes)"
                        />
                        <span className="text-gray-500">–</span>
                        <input
                          type="number"
                          min={toOptionalInt(formData.durationMinutes) ?? 1}
                          max={43200}
                          value={formData.durationMaxMinutes}
                          onChange={(e) => setFormData({ ...formData, durationMaxMinutes: e.target.value })}
                          className="block w-full min-w-0 px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                          placeholder="—"
                          aria-label="Repair time up to (minutes)"
                        />
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-gray-500">
                    Warranty and the usual repair time come from the template and its part types; set a time here only when this repair differs.
                  </p>
                </div>

                <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h3 className="text-sm font-medium text-gray-700 mb-3">
                    Campaign
                    {service && campaignStatus(service) && (
                      <span className="ml-2 text-xs font-normal text-gray-500">
                        ({{ running: 'running now', scheduled: 'not started yet', ended: 'ended' }[campaignStatus(service)!]})
                      </span>
                    )}
                  </h3>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="service-form-campaign-price" className="block text-xs font-medium text-gray-600 mb-1">Campaign price</label>
                      <input id="service-form-campaign-price"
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
                      <label htmlFor="service-form-starts" className="block text-xs font-medium text-gray-600 mb-1">Starts</label>
                      <input id="service-form-starts"
                        type="datetime-local"
                        value={formData.campaignStartsAt}
                        onChange={(e) => setFormData({ ...formData, campaignStartsAt: e.target.value })}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="service-form-ends" className="block text-xs font-medium text-gray-600 mb-1">Ends</label>
                      <input id="service-form-ends"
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
                    <h3 className="text-sm font-medium text-gray-700 mb-1">Custom fields</h3>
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
                    <span id="service-form-active" className="text-sm font-medium text-gray-700">Active Status</span>
                    <p className="text-xs text-gray-500">Enable this service for use</p>
                  </div>
                  <button role="switch" aria-checked={formData.isActive} aria-labelledby="service-form-active"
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

            {activeTab === 'description' && (
              <div className="space-y-4">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <h3 className="text-sm font-medium text-blue-800 mb-1">The service’s own description</h3>
                  <p className="text-xs text-blue-700">
                    Shown on its page instead of the service type’s description. Leave it empty to use the type’s.
                    Placeholders such as {'{entity_name}'} and {'{price}'} are filled when it is sent to the store.
                  </p>
                </div>
                {!stripTrailingEmptyBlocks(formData.descriptionHtml) && templateDescription && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3">
                    <p className="text-sm text-gray-600">Empty: the service type’s description is used.</p>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, descriptionHtml: templateDescription })}
                      className="shrink-0 text-sm font-medium text-blue-700 hover:underline"
                    >
                      Start from the type’s description
                    </button>
                  </div>
                )}
                <RichTextEditor
                  value={formData.descriptionHtml}
                  onChange={(html) => setFormData({ ...formData, descriptionHtml: html })}
                  minHeight={240}
                />
              </div>
            )}

            {activeTab === 'seo' && (
              <div className="space-y-5">
                <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                  <h3 className="text-sm font-medium text-blue-800 mb-1">Search Engine Optimization</h3>
                  <p className="text-xs text-blue-700">Customize how this service appears in search engine results.</p>
                </div>

                <div>
                  <label htmlFor="service-form-seo-title" className="block text-sm font-medium text-gray-700 mb-1">SEO Title</label>
                  <input id="service-form-seo-title"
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
                  <label htmlFor="service-form-seo-description" className="block text-sm font-medium text-gray-700 mb-1">SEO Description</label>
                  <textarea id="service-form-seo-description"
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
                  <h3 className="text-xs font-medium text-gray-500 uppercase mb-2">Search Preview</h3>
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
