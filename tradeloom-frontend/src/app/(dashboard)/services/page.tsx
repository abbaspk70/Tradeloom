'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { serviceApi, serviceTemplateApi, entityApi } from '@/lib/api';
import { Pagination, SearchableSelect } from '@/components/ui';
import { GenerateServiceModal } from '@/components/services/GenerateServiceModal';
import { EntityPicker } from '@/components/entities/EntityPicker';
import { ImportExportDrawer } from '@/components/import-export/ImportExportDrawer';
import type { ColumnDef, ImportResult } from '@/components/import-export/ImportExportDrawer';
import { generateCSV, downloadCSV } from '@/lib/csv';
import type { SearchableSelectOption } from '@/components/ui';
import type {
  Service,
  ServiceTemplate,
  Entity,
  CreateServiceData,
  UpdateServiceData,
  PageMeta,
  ServicePageQuery,
} from '@/types';

// Icons
const SearchIcon = () => (
  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
  </svg>
);

const PlusIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
  </svg>
);

const DownloadIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
  </svg>
);

const UploadIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
  </svg>
);

const EditIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
  </svg>
);

const TrashIcon = () => (
  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
  </svg>
);

const CloseIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);

// ---------------------------------------------------------------------------
// Column definitions (outside component for stability)
// ---------------------------------------------------------------------------

const SERVICE_IMPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'serviceTemplate', label: 'Service Template', required: true, aliases: ['servicetemplate', 'service_template', 'template'], group: 'Basic' },
  { key: 'entity', label: 'Entity', required: true, aliases: ['entity', 'entityname', 'entity_name'], group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic' },
  { key: 'sku', label: 'SKU', group: 'Basic' },
  { key: 'serviceVariant', label: 'Service Variant', aliases: ['servicevariant', 'service_variant', 'variantkey', 'variant_key'], group: 'Basic' },
  { key: 'price', label: 'Price', group: 'Basic' },
  { key: 'currency', label: 'Currency', group: 'Basic' },
  { key: 'entityVariant', label: 'Entity Variant', aliases: ['entityvariant', 'entity_variant'], group: 'Basic' },
  { key: 'isActive', label: 'Active', aliases: ['isactive', 'is_active', 'active'], group: 'Basic' },
  { key: 'seoTitle', label: 'SEO Title', aliases: ['seotitle', 'seo_title'], group: 'SEO' },
  { key: 'seoDescription', label: 'SEO Description', aliases: ['seodescription', 'seo_description'], group: 'SEO' },
  { key: 'image', label: 'Image', group: 'Media' },
  { key: 'icon', label: 'Icon', group: 'Media' },
];

const SERVICE_EXPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'serviceTemplate', label: 'Service Template', required: true, group: 'Basic' },
  { key: 'entity', label: 'Entity', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic', defaultSelected: true },
  { key: 'sku', label: 'SKU', group: 'Basic', defaultSelected: true },
  { key: 'serviceVariant', label: 'Service Variant', group: 'Basic', defaultSelected: true },
  { key: 'entityVariant', label: 'Entity Variant', group: 'Basic', defaultSelected: true },
  { key: 'price', label: 'Price', group: 'Basic', defaultSelected: true },
  { key: 'currency', label: 'Currency', group: 'Basic', defaultSelected: true },
  { key: 'isActive', label: 'Active', group: 'Basic', defaultSelected: true },
  { key: 'seoTitle', label: 'SEO Title', group: 'SEO', defaultSelected: false },
  { key: 'seoDescription', label: 'SEO Description', group: 'SEO', defaultSelected: false },
  { key: 'image', label: 'Image', group: 'Media', defaultSelected: false },
  { key: 'icon', label: 'Icon', group: 'Media', defaultSelected: false },
];

const SERVICE_IMPORT_TEMPLATE_ROWS: Record<string, string>[] = [
  {
    name: 'Battery Replacement iPhone 15',
    serviceTemplate: 'Battery Replacement',
    entity: 'iPhone 15',
    slug: 'battery-replacement-iphone-15',
    sku: 'SKU-001',
    serviceVariant: 'Original',
    price: '999',
    currency: 'SEK',
    entityVariant: '',
    isActive: 'true',
    seoTitle: 'Battery Replacement Service',
    seoDescription: 'Professional battery replacement for iPhone 15',
    image: '',
    icon: '',
  },
  {
    name: 'Screen Repair iPhone 15 Pro',
    serviceTemplate: 'Screen Repair',
    entity: 'iPhone 15',
    slug: 'screen-repair-iphone-15-pro',
    sku: 'SKU-002',
    serviceVariant: 'Premium',
    price: '1499',
    currency: 'SEK',
    entityVariant: 'Pro',
    isActive: 'true',
    seoTitle: 'Screen Repair Service',
    seoDescription: 'Expert screen repair for iPhone 15 Pro',
    image: '',
    icon: '',
  },
];

export default function ServicesPage() {
  const { getToken } = useAuth();
  const [services, setServices] = useState<Service[]>([]);
  const [pageMeta, setPageMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  // Bumped after a create/update/delete/import/generate to refetch the current page
  const [reloadCount, setReloadCount] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const [templates, setTemplates] = useState<ServiceTemplate[]>([]);
  // The form's entity with its variants (looked up by id when editing)
  const [formEntity, setFormEntity] = useState<Entity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [activeTab, setActiveTab] = useState<'basic' | 'seo' | 'media'>('basic');

  // Filtering and search
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterTemplateId, setFilterTemplateId] = useState('');
  const [filterEntityId, setFilterEntityId] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');

  // Import/Export drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'import' | 'export'>('import');

  const openDrawer = (tab: 'import' | 'export') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  // Service generation
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    sku: '',
    variantKey: '',
    price: '',
    currency: 'SEK',
    seoTitle: '',
    seoDescription: '',
    image: '',
    icon: '',
    isActive: true,
    serviceTemplateId: '',
    entityId: '',
    entityVariantId: '',
  });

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

  // SearchableSelect options for templates
  const templateSelectOptions = useMemo<SearchableSelectOption[]>(() => {
    return templates.map((t) => ({
      value: t.id,
      label: t.name,
      description: t.key,
    }));
  }, [templates]);

  // Filters as the API takes them; search and filters run in the database
  const serviceQuery = useMemo<ServicePageQuery>(
    () => ({
      search: debouncedSearch.trim() || undefined,
      serviceTemplateId: filterTemplateId || undefined,
      entityId: filterEntityId || undefined,
      isActive: filterStatus === 'all' ? undefined : filterStatus === 'active',
    }),
    [debouncedSearch, filterTemplateId, filterEntityId, filterStatus],
  );

  // Typing waits 300 ms before searching; any filter change starts at page 1
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);
  const [previousQuery, setPreviousQuery] = useState(serviceQuery);
  if (previousQuery !== serviceQuery) {
    setPreviousQuery(serviceQuery);
    setPage(1);
  }

  const requestKey = JSON.stringify({ ...serviceQuery, page, reloadCount });
  const servicesLoading = loadedKey !== requestKey;

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    // A response for a query that is no longer current is ignored
    let cancelled = false;
    serviceApi
      .getPage(token, { ...serviceQuery, page })
      .then((result) => {
        if (cancelled) return;
        setServices(result.data);
        setPageMeta(result.meta);
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load services');
        setLoadedKey(requestKey);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, serviceQuery, page, requestKey]);

  // Templates feed the filter and the form; entities are searched by EntityPicker
  const fetchLookups = useCallback(
    (token: string) =>
      serviceTemplateApi
        .getAll(token)
        .then(setTemplates)
        .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load data'))
        .finally(() => setLoading(false)),
    [],
  );

  const loadLookups = useCallback(async () => {
    const token = getToken();
    if (token) await fetchLookups(token);
  }, [getToken, fetchLookups]);

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) fetchLookups(token);
  }, [getToken, fetchLookups]);

  // After a create/update/delete/import/generate
  const loadData = useCallback(async () => {
    setReloadCount((count) => count + 1);
    await loadLookups();
  }, [loadLookups]);

  const resetForm = () => {
    setFormData({
      name: '',
      slug: '',
      sku: '',
      variantKey: '',
      price: '',
      currency: 'SEK',
      seoTitle: '',
      seoDescription: '',
      image: '',
      icon: '',
      isActive: true,
      serviceTemplateId: '',
      entityId: '',
      entityVariantId: '',
    });
    setActiveTab('basic');
  };

  const openCreateModal = () => {
    setEditingService(null);
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (service: Service) => {
    setEditingService(service);
    setFormData({
      name: service.name,
      slug: service.slug,
      sku: service.sku || '',
      variantKey: service.variantKey || '',
      price: service.price?.toString() || '',
      currency: service.currency,
      seoTitle: service.seoTitle || '',
      seoDescription: service.seoDescription || '',
      image: service.image || '',
      icon: service.icon || '',
      isActive: service.isActive,
      serviceTemplateId: service.serviceTemplateId,
      entityId: service.entityId,
      entityVariantId: service.entityVariantId || '',
    });
    setActiveTab('basic');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = getToken();
      if (!token) return;

      const data: CreateServiceData | UpdateServiceData = {
        name: formData.name,
        slug: formData.slug || undefined,
        sku: formData.sku || undefined,
        variantKey: formData.variantKey || undefined,
        price: formData.price ? parseFloat(formData.price) : undefined,
        currency: formData.currency,
        seoTitle: formData.seoTitle || undefined,
        seoDescription: formData.seoDescription || undefined,
        image: formData.image || undefined,
        icon: formData.icon || undefined,
        isActive: formData.isActive,
        serviceTemplateId: formData.serviceTemplateId,
        entityId: formData.entityId,
        entityVariantId: formData.entityVariantId || undefined,
      };

      if (editingService) {
        await serviceApi.update(token, editingService.id, data);
      } else {
        await serviceApi.create(token, data as CreateServiceData);
      }

      setIsModalOpen(false);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save service');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this service?')) return;
    try {
      const token = getToken();
      if (!token) return;
      await serviceApi.delete(token, id);
      setSuccessMessage('Service deleted successfully');
      setTimeout(() => setSuccessMessage(null), 3000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete service');
    }
  };


  // Helper to get variant label from template's variantSchema
  const getVariantLabel = useCallback((service: Service): string => {
    if (!service.variantKey || !service.serviceTemplate?.variantSchema) return '';
    const schema = service.serviceTemplate.variantSchema as { options?: Array<{ key: string; label?: string; active?: boolean }> };
    if (!schema.options) return service.variantKey;
    const option = schema.options.find(opt => opt.key === service.variantKey && opt.active !== false);
    return option?.label ?? service.variantKey;
  }, []);

  const handleImport = useCallback(
    async (token: string, rows: Record<string, string>[]): Promise<ImportResult> => {
      const parsedServices = rows.map(row => ({
        name: row.name,
        serviceTemplate: row.serviceTemplate,
        entity: row.entity,
        slug: row.slug,
        sku: row.sku,
        serviceVariant: row.serviceVariant,
        price: row.price ? parseFloat(row.price) : undefined,
        currency: row.currency,
        entityVariant: row.entityVariant,
        isActive: row.isActive
          ? row.isActive.trim().toLowerCase() === 'true' || row.isActive.trim() === '1' || row.isActive.trim().toLowerCase() === 'yes'
          : undefined,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        image: row.image,
        icon: row.icon,
      }));
      const result = await serviceApi.bulkImport(token, parsedServices);
      return {
        created: result.created,
        updated: result.updated,
        errors: result.errors.map(e => ({ error: e })),
      };
    },
    [],
  );

  const hasActiveFilters = !!(searchQuery || filterTemplateId || filterEntityId || filterStatus !== 'all');

  const handleExport = useCallback(
    async (_token: string, selectedColumnKeys: string[], scope: 'all' | 'selected') => {
      const token = getToken();
      if (!token) return;
      // Export every matching service, not just the page on screen
      const servicesToExport = await serviceApi.getAllPages(token, scope === 'selected' ? serviceQuery : {});
      if (servicesToExport.length === 0) return;

      const headers = selectedColumnKeys.map(key => {
        const col = SERVICE_EXPORT_COLUMNS.find(c => c.key === key);
        return col?.label ?? key;
      });

      const rows = servicesToExport.map(s => {
        return selectedColumnKeys.map(key => {
          switch (key) {
            case 'name': return s.name;
            case 'slug': return s.slug;
            case 'serviceTemplate': return s.serviceTemplate?.name ?? '';
            case 'entity': return s.entity?.name ?? '';
            case 'sku': return s.sku ?? '';
            case 'serviceVariant': return getVariantLabel(s);
            case 'entityVariant': return s.entityVariant?.name ?? '';
            case 'price': return s.price?.toString() ?? '';
            case 'currency': return s.currency;
            case 'isActive': return s.isActive ? 'true' : 'false';
            case 'seoTitle': return s.seoTitle ?? '';
            case 'seoDescription': return s.seoDescription ?? '';
            case 'image': return s.image ?? '';
            case 'icon': return s.icon ?? '';
            default: return '';
          }
        });
      });

      downloadCSV(
        generateCSV(headers, rows),
        `services-export-${new Date().toISOString().split('T')[0]}.csv`,
      );
    },
    [getToken, serviceQuery, getVariantLabel],
  );


  // Service Generation
  const handleGenerate = async (data: {
    entityIds: string[];
    templateIds: string[];
    variantSelections?: Record<string, string[]>;
    entityVariantSelections?: Record<string, string[]>;
    price?: number;
    currency?: string;
  }) => {
    try {
      setGenerating(true);
      const token = getToken();
      if (!token) return;

      const result = await serviceApi.generate(token, data);
      setSuccessMessage(`Generated ${result.created} service(s)${result.errors.length > 0 ? ` with ${result.errors.length} error(s)` : ''}`);
      if (result.errors.length > 0) {
        setError(result.errors.join('\n'));
      }
      setTimeout(() => setSuccessMessage(null), 5000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate services');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Services</h1>
            <p className="mt-1 text-sm text-gray-500">
              Manage your services linked to templates and entities
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setIsGenerateModalOpen(true)}
              className="inline-flex items-center px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 shadow-sm transition-colors"
            >
              <PlusIcon />
              <span className="ml-2">Generate from Templates</span>
            </button>
            <button
              onClick={() => openDrawer('import')}
              className="inline-flex items-center px-3 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors"
            >
              <UploadIcon />
              <span className="ml-2">Import</span>
            </button>
            <button
              onClick={() => openDrawer('export')}
              className="inline-flex items-center px-3 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors"
            >
              <DownloadIcon />
              <span className="ml-2">Export</span>
            </button>
            <button
              onClick={openCreateModal}
              className="inline-flex items-center px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 shadow-sm transition-colors"
            >
              <PlusIcon />
              <span className="ml-2">Add Service</span>
            </button>
          </div>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
          <span className="whitespace-pre-line">{error}</span>
          <button onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            <CloseIcon />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="mb-4 p-4 bg-green-50 border border-green-200 text-green-700 rounded-lg flex items-center justify-between">
          <span>{successMessage}</span>
          <button onClick={() => setSuccessMessage(null)} className="text-green-500 hover:text-green-700">
            <CloseIcon />
          </button>
        </div>
      )}

      {/* Search and Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 mb-6">
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Search */}
          <div className="flex-1">
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <SearchIcon />
              </div>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, slug, or SKU..."
                className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-blue-500 focus:border-blue-500 text-sm"
              />
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-3">
            <div className="w-48">
              <SearchableSelect
                options={templateSelectOptions}
                value={filterTemplateId}
                onChange={setFilterTemplateId}
                placeholder="All Templates"
                searchPlaceholder="Search templates..."
                emptyMessage="No templates found"
              />
            </div>

            <div className="w-48">
              <EntityPicker
                value={filterEntityId}
                onChange={(entity) => setFilterEntityId(entity?.id ?? '')}
                placeholder="All Entities"
              />
            </div>

            <div className="w-36">
              <SearchableSelect
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Inactive' },
                ]}
                value={filterStatus === 'all' ? '' : filterStatus}
                onChange={(v) => setFilterStatus((v || 'all') as 'all' | 'active' | 'inactive')}
                placeholder="All Status"
              />
            </div>

            {(searchQuery || filterTemplateId || filterEntityId || filterStatus !== 'all') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setFilterTemplateId('');
                  setFilterEntityId('');
                  setFilterStatus('all');
                }}
                className="px-3 py-2 text-sm text-gray-600 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {/* Results count */}
        <div className="mt-3 text-sm text-gray-500">
          {pageMeta ? `${pageMeta.total.toLocaleString()} service${pageMeta.total === 1 ? '' : 's'}` : ''}
          {hasActiveFilters ? ' match the filters' : ''}
        </div>
      </div>

      {/* Services Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Service</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Template</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Entity</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Variant</th>
                <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Price</th>
                <th className="px-6 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {services.map((service) => (
                <tr key={service.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex items-center">
                      {service.icon && (
                        <img src={service.icon} alt="" className="w-8 h-8 rounded mr-3 object-contain bg-gray-100" />
                      )}
                      <div>
                        <div className="text-sm font-medium text-gray-900">{service.name}</div>
                        <div className="text-xs text-gray-500">{service.slug}</div>
                        {service.sku && <div className="text-xs text-gray-400">SKU: {service.sku}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                      {service.serviceTemplate?.name || '-'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-700">
                    {service.entity?.name || '-'}
                  </td>
                  <td className="px-6 py-4">
                    {service.entityVariant ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
                        {service.entityVariant.name}
                      </span>
                    ) : (
                      <span className="text-sm text-gray-400">-</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    {service.price ? (
                      <div className="text-sm font-medium text-gray-900">
                        {parseFloat(service.price.toString()).toLocaleString('sv-SE')} {service.currency}
                      </div>
                    ) : (
                      <span className="text-sm text-gray-400">-</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                      service.isActive
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-600'
                    }`}>
                      <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${service.isActive ? 'bg-green-500' : 'bg-gray-400'}`}></span>
                      {service.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openEditModal(service)}
                        className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit"
                      >
                        <EditIcon />
                      </button>
                      <button
                        onClick={() => handleDelete(service.id)}
                        className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!servicesLoading && services.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <div className="text-gray-400 mb-2">
                      <svg className="w-12 h-12 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M12 12h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <p className="text-gray-500 font-medium">No services found</p>
                    <p className="text-gray-400 text-sm mt-1">
                      {!hasActiveFilters
                        ? 'Click "Add Service" to create your first service.'
                        : 'Try adjusting your search or filters.'}
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pageMeta && (
          <div className="px-6 pb-4">
            <Pagination meta={pageMeta} onPageChange={setPage} disabled={servicesLoading} />
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h2 className="text-xl font-bold text-gray-900">
                {editingService ? 'Edit Service' : 'Create New Service'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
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
                          options={templateSelectOptions}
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
                        placeholder="Enter SEO title (50-60 characters recommended)"
                      />
                      <p className="mt-1 text-xs text-gray-500">{formData.seoTitle.length}/60 characters</p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">SEO Description</label>
                      <textarea
                        value={formData.seoDescription}
                        onChange={(e) => setFormData({ ...formData, seoDescription: e.target.value })}
                        rows={4}
                        className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
                        placeholder="Enter meta description (150-160 characters recommended)"
                      />
                      <p className="mt-1 text-xs text-gray-500">{formData.seoDescription.length}/160 characters</p>
                    </div>

                    {/* SEO Preview */}
                    <div className="p-4 bg-gray-50 rounded-lg border border-gray-200">
                      <h4 className="text-xs font-medium text-gray-500 uppercase mb-2">Search Preview</h4>
                      <div className="space-y-1">
                        <p className="text-blue-700 text-lg font-medium truncate">
                          {formData.seoTitle || formData.name || 'Service Title'}
                        </p>
                        <p className="text-green-700 text-sm">example.com/services/{formData.slug || 'service-slug'}</p>
                        <p className="text-gray-600 text-sm line-clamp-2">
                          {formData.seoDescription || 'Service description will appear here...'}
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
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                className="px-6 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-sm transition-colors"
              >
                {editingService ? 'Save Changes' : 'Create Service'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import / Export Drawer */}
      <ImportExportDrawer
        isOpen={drawerOpen}
        defaultTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        onImportSuccess={loadData}
        getToken={getToken}
        domainLabel="Service"
        importColumns={SERVICE_IMPORT_COLUMNS}
        templateRows={SERVICE_IMPORT_TEMPLATE_ROWS}
        onImport={handleImport}
        exportColumns={SERVICE_EXPORT_COLUMNS}
        onExport={handleExport}
        preSelectedCount={hasActiveFilters ? pageMeta?.total : undefined}
        preSelectedLabel="Filtered results"
      />

      {/* Generate Services Modal */}
      <GenerateServiceModal
        isOpen={isGenerateModalOpen}
        onClose={() => setIsGenerateModalOpen(false)}
        onGenerate={handleGenerate}
        templates={templates}
        isLoading={generating}
      />
    </div>
  );
}

