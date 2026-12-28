'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { businessProfileApi, customFieldApi, serviceApi, serviceTemplateApi } from '@/lib/api';
import { DEFAULT_CURRENCY } from '@tradeloom/contracts';
import { GenerateServiceModal } from '@/components/services/GenerateServiceModal';
import { ServiceFilters } from '@/components/services/ServiceFilters';
import type { ServiceStatusFilter } from '@/components/services/ServiceFilters';
import { ServiceForm } from '@/components/services/ServiceForm';
import { ServiceTable } from '@/components/services/ServiceTable';
import { BulkEditServicesModal } from '@/components/services/BulkEditServicesModal';
import { CloseIcon, DownloadIcon, PlusIcon, UploadIcon } from '@/components/services/icons';
import {
  SERVICE_EXPORT_COLUMNS,
  SERVICE_IMPORT_COLUMNS,
  SERVICE_IMPORT_TEMPLATE_ROWS,
  customFieldColumns,
  serviceExportValue,
  toServiceImportRow,
} from '@/components/services/service-csv';
import { ImportExportDrawer } from '@/components/import-export/ImportExportDrawer';
import { spreadsheetRows } from '@/components/import-export/parse-csv-file';
import { CLEAR_CELL } from '@/components/import-export/cells';
import type { ImportResult } from '@/components/import-export/ImportExportDrawer';
import { generateCSV, downloadCSV } from '@/lib/csv';
import type { SearchableSelectOption } from '@/components/ui';
import type { BulkUpdateServicesData, CustomField, GenerateServicesData, PartAvailability, Service, ServiceTemplate, PageMeta, ServicePageQuery } from '@/types';

export default function ServicesPage() {
  const { getToken } = useAuth();
  const [services, setServices] = useState<Service[]>([]);
  const [pageMeta, setPageMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  // Bumped after a create/update/delete/import/generate to refetch the current page
  const [reloadCount, setReloadCount] = useState(0);
  const [loadedKey, setLoadedKey] = useState('');
  const [templates, setTemplates] = useState<ServiceTemplate[]>([]);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Service | null>(null);

  // Filtering and search
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterTemplateId, setFilterTemplateId] = useState('');
  const [filterEntityId, setFilterEntityId] = useState('');
  const [filterStatus, setFilterStatus] = useState<ServiceStatusFilter>('all');
  const [filterAvailability, setFilterAvailability] = useState<PartAvailability | ''>('');

  // Bulk edit: rows checked across pages, and which set the open dialog changes
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkScope, setBulkScope] = useState<'selected' | 'filtered' | null>(null);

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
      availability: filterAvailability || undefined,
    }),
    [debouncedSearch, filterTemplateId, filterEntityId, filterStatus, filterAvailability],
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

  // Every price is in the shop's currency (business profile)
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY);

  // Templates feed the filter and the form, custom fields the form and CSV columns;
  // entities are searched by EntityPicker
  const fetchLookups = useCallback(
    (token: string) =>
      Promise.all([serviceTemplateApi.getAll(token), customFieldApi.getAll(token), businessProfileApi.get(token)])
        .then(([templateList, fieldList, profile]) => {
          setTemplates(templateList);
          setCustomFields(fieldList);
          setCurrency(profile?.currency ?? DEFAULT_CURRENCY);
        })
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

  const openCreateModal = () => {
    setEditingService(null);
    setIsModalOpen(true);
  };

  const openEditModal = (service: Service) => {
    setEditingService(service);
    setIsModalOpen(true);
  };

  const handleSaved = () => {
    setIsModalOpen(false);
    loadData();
  };

  // Takes a repair off its device's repair list (or puts it back) without losing it
  const handleToggleActive = async (service: Service) => {
    try {
      const token = getToken();
      if (!token) return;
      await serviceApi.update(token, service.id, { isActive: !service.isActive });
      setSuccessMessage(
        service.isActive
          ? `${service.name} deactivated: it no longer appears in its device's repair list`
          : `${service.name} activated`,
      );
      setTimeout(() => setSuccessMessage(null), 5000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update service');
    }
  };

  const handleDelete = async (service: Service) => {
    const confirmed = confirm(
      `Delete ${service.name}?\n\nIts store page is removed and its address will lead to the device's repair page. ` +
        'To take it off the store for a while, deactivate it instead.',
    );
    if (!confirmed) return;
    try {
      const token = getToken();
      if (!token) return;
      await serviceApi.delete(token, service.id);
      setSuccessMessage('Service deleted successfully');
      setTimeout(() => setSuccessMessage(null), 3000);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete service');
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setFilterTemplateId('');
    setFilterEntityId('');
    setFilterStatus('all');
    setFilterAvailability('');
  };

  // Every chosen service gets the same change; the "filtered" set is fetched in full
  const applyBulkEdit = async (changes: BulkUpdateServicesData['data']) => {
    const token = getToken();
    if (!token) return;
    const ids =
      bulkScope === 'selected'
        ? [...selectedIds]
        : (await serviceApi.getAllPages(token, serviceQuery)).map((s) => s.id);
    const result = await serviceApi.bulkUpdate(token, ids, changes);
    setBulkScope(null);
    setSelectedIds(new Set());
    setSuccessMessage(`Updated ${result.updated} service(s)`);
    setTimeout(() => setSuccessMessage(null), 5000);
    if (result.skipped.length > 0) {
      const names = result.skipped.map((s) => s.name);
      setError(
        `${names.length} service(s) left unchanged: the campaign price would not be below their price. ` +
          `${names.slice(0, 10).join(', ')}${names.length > 10 ? ` and ${names.length - 10} more` : ''}`,
      );
    }
    loadData();
  };

  const handleImport = useCallback(
    async (token: string, rows: Record<string, string>[]): Promise<ImportResult> => {
      const result = await serviceApi.bulkImport(
        token,
        rows.map((row, index) => toServiceImportRow(row, index, customFields)),
      );
      return {
        created: result.created,
        updated: result.updated,
        errors: spreadsheetRows(result.errors),
      };
    },
    [customFields],
  );

  const importColumns = useMemo(() => [...SERVICE_IMPORT_COLUMNS, ...customFieldColumns(customFields)], [customFields]);
  const exportColumns = useMemo(() => [...SERVICE_EXPORT_COLUMNS, ...customFieldColumns(customFields)], [customFields]);

  const hasActiveFilters = !!(
    searchQuery || filterTemplateId || filterEntityId || filterStatus !== 'all' || filterAvailability
  );

  const handleExport = useCallback(
    async (_token: string, selectedColumnKeys: string[], scope: 'all' | 'selected') => {
      const token = getToken();
      if (!token) return;
      // Export every matching service, not just the page on screen
      const servicesToExport = await serviceApi.getAllPages(token, scope === 'selected' ? serviceQuery : {});
      if (servicesToExport.length === 0) return;

      const headers = selectedColumnKeys.map(key => {
        const col = exportColumns.find(c => c.key === key);
        return col?.label ?? key;
      });
      const rows = servicesToExport.map(s => selectedColumnKeys.map(key => serviceExportValue(s, key)));

      downloadCSV(
        generateCSV(headers, rows, await businessProfileApi.csvSeparator(token)),
        `services-export-${new Date().toISOString().split('T')[0]}.csv`,
      );
    },
    [getToken, serviceQuery, exportColumns],
  );

  // Service Generation
  const handleGenerate = async (data: GenerateServicesData) => {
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
            <Link
              href="/services/coverage"
              className="inline-flex items-center px-3 py-2 border border-gray-300 shadow-sm text-sm font-medium rounded-lg text-gray-700 bg-white hover:bg-gray-50 transition-colors"
            >
              Coverage
            </Link>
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
          <button type="button" aria-label="Dismiss" onClick={() => setError(null)} className="text-red-500 hover:text-red-700">
            <CloseIcon />
          </button>
        </div>
      )}

      {successMessage && (
        <div className="mb-4 p-4 bg-green-50 border border-green-200 text-green-700 rounded-lg flex items-center justify-between">
          <span>{successMessage}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setSuccessMessage(null)} className="text-green-500 hover:text-green-700">
            <CloseIcon />
          </button>
        </div>
      )}

      <ServiceFilters
        search={searchQuery}
        onSearchChange={setSearchQuery}
        templateId={filterTemplateId}
        onTemplateChange={setFilterTemplateId}
        entityId={filterEntityId}
        onEntityChange={setFilterEntityId}
        status={filterStatus}
        onStatusChange={setFilterStatus}
        availability={filterAvailability}
        onAvailabilityChange={setFilterAvailability}
        onClear={clearFilters}
        templateOptions={templateSelectOptions}
        pageMeta={pageMeta}
        hasActiveFilters={hasActiveFilters}
      />

      {(selectedIds.size > 0 || (hasActiveFilters && !!pageMeta?.total)) && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900">
          {selectedIds.size > 0 && (
            <>
              <span>{selectedIds.size} selected</span>
              <button onClick={() => setBulkScope('selected')} className="font-medium text-blue-700 hover:underline">
                Edit selected
              </button>
              <button onClick={() => setSelectedIds(new Set())} className="text-blue-700 hover:underline">
                Clear selection
              </button>
            </>
          )}
          {hasActiveFilters && !!pageMeta?.total && (
            <button onClick={() => setBulkScope('filtered')} className="font-medium text-blue-700 hover:underline">
              Edit all {pageMeta.total.toLocaleString()} matching the filters
            </button>
          )}
        </div>
      )}

      <ServiceTable
        services={services}
        pageMeta={pageMeta}
        loading={servicesLoading}
        hasActiveFilters={hasActiveFilters}
        onPageChange={setPage}
        onEdit={openEditModal}
        onToggleActive={handleToggleActive}
        onDelete={handleDelete}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        currency={currency}
      />

      {bulkScope && (
        <BulkEditServicesModal
          count={bulkScope === 'selected' ? selectedIds.size : (pageMeta?.total ?? 0)}
          scopeLabel={bulkScope === 'selected' ? 'the selected services' : 'every service matching the filters'}
          onClose={() => setBulkScope(null)}
          onApply={applyBulkEdit}
        />
      )}

      {isModalOpen && (
        <ServiceForm
          key={editingService?.id ?? 'new'}
          service={editingService}
          templates={templates}
          templateOptions={templateSelectOptions}
          customFields={customFields}
          onClose={() => setIsModalOpen(false)}
          onSaved={handleSaved}
          onError={setError}
        />
      )}

      {/* Import / Export Drawer */}
      <ImportExportDrawer
        isOpen={drawerOpen}
        defaultTab={drawerTab}
        onClose={() => setDrawerOpen(false)}
        onImportSuccess={loadData}
        getToken={getToken}
        domainLabel="Service"
        importColumns={importColumns}
        templateRows={SERVICE_IMPORT_TEMPLATE_ROWS}
        formatNote={
          <>
            A row with an <strong>ID</strong> updates that service. An empty cell keeps the stored value; a cell
            with only <strong>{CLEAR_CELL}</strong> clears it (SKU, price, entity variant, times, campaign, SEO
            and custom fields). Services have no image: their pages show the entity&apos;s.
          </>
        }
        onImport={handleImport}
        exportColumns={exportColumns}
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

