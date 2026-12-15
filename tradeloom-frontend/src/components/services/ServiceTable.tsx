'use client';

import { Pagination } from '@/components/ui';
import type { PageMeta, Service } from '@/types';
import { EditIcon, TrashIcon } from './icons';
import { PART_AVAILABILITY_LABELS } from './part-availability';
import { campaignStatus } from './campaign';

const AVAILABILITY_STYLES: Record<Service['availability'], string> = {
  in_stock: 'text-green-700',
  order: 'text-amber-700',
  unavailable: 'text-red-700',
};

interface ServiceTableProps {
  services: Service[];
  pageMeta: PageMeta | null;
  loading: boolean;
  hasActiveFilters: boolean;
  onPageChange: (page: number) => void;
  onEdit: (service: Service) => void;
  // Deactivating is the usual way to take a repair off the store; delete is final
  onToggleActive: (service: Service) => void;
  onDelete: (service: Service) => void;
  // Rows checked for bulk edit (may include rows of other pages)
  selectedIds: Set<string>;
  onSelectionChange: (selectedIds: Set<string>) => void;
  // The shop's currency (business profile): every price is in it
  currency: string;
}

/** One page of services with edit/delete actions and the pager. */
export function ServiceTable({
  services,
  pageMeta,
  loading,
  hasActiveFilters,
  onPageChange,
  onEdit,
  onToggleActive,
  onDelete,
  selectedIds,
  onSelectionChange,
  currency,
}: ServiceTableProps) {
  const allOnPageSelected = services.length > 0 && services.every((s) => selectedIds.has(s.id));
  const toggle = (ids: string[], selected: boolean) => {
    const next = new Set(selectedIds);
    ids.forEach((id) => (selected ? next.add(id) : next.delete(id)));
    onSelectionChange(next);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="pl-6 py-3 w-8">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  checked={allOnPageSelected}
                  onChange={(e) => toggle(services.map((s) => s.id), e.target.checked)}
                  className="rounded border-gray-300"
                />
              </th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Service</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Template</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Entity</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Variant</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Price</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-600 uppercase tracking-wider">Availability</th>
              <th className="px-6 py-3 text-center text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-right text-xs font-semibold text-gray-600 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {services.map((service) => (
              <tr key={service.id} className="hover:bg-gray-50 transition-colors">
                <td className="pl-6 py-4">
                  <input
                    type="checkbox"
                    aria-label={`Select ${service.name}`}
                    checked={selectedIds.has(service.id)}
                    onChange={(e) => toggle([service.id], e.target.checked)}
                    className="rounded border-gray-300"
                  />
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center">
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
                  {campaignStatus(service) === 'running' && service.campaignPrice != null ? (
                    <div className="text-sm">
                      <span className="font-medium text-red-700">
                        {Number(service.campaignPrice).toLocaleString('sv-SE')} {currency}
                      </span>
                      {service.price && (
                        <span className="ml-1 text-gray-400 line-through">{Number(service.price).toLocaleString('sv-SE')}</span>
                      )}
                    </div>
                  ) : service.price ? (
                    <div className="text-sm font-medium text-gray-900">
                      {service.priceIsFrom && <span className="font-normal text-gray-500">från </span>}
                      {parseFloat(service.price.toString()).toLocaleString('sv-SE')} {currency}
                    </div>
                  ) : (
                    <span className="text-sm text-gray-400">-</span>
                  )}
                  {campaignStatus(service) === 'scheduled' && service.campaignStartsAt && (
                    <div className="text-xs text-gray-500">
                      Campaign from {new Date(service.campaignStartsAt).toLocaleDateString('sv-SE')}
                    </div>
                  )}
                </td>
                <td className="px-6 py-4 text-sm">
                  <div className={AVAILABILITY_STYLES[service.availability]}>
                    {PART_AVAILABILITY_LABELS[service.availability]}
                    {service.availability === 'order' && service.leadTimeDays != null && `, ${service.leadTimeDays} d`}
                  </div>
                  {service.durationMinutes != null && (
                    <div className="text-xs text-gray-500">
                      {service.durationMinutes}
                      {service.durationMaxMinutes != null && `–${service.durationMaxMinutes}`} min
                    </div>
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
                      onClick={() => onEdit(service)}
                      className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      title="Edit"
                    >
                      <EditIcon />
                    </button>
                    <button
                      onClick={() => onToggleActive(service)}
                      className="px-2.5 py-1 text-xs font-medium text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      {service.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      onClick={() => onDelete(service)}
                      className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Delete"
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!loading && services.length === 0 && (
              <tr>
                <td colSpan={9} className="px-6 py-12 text-center">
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
          <Pagination meta={pageMeta} onPageChange={onPageChange} disabled={loading} />
        </div>
      )}
    </div>
  );
}
