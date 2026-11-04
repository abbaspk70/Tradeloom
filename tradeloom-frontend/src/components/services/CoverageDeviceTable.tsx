'use client';

import type { CoverageDevice, CoverageSummary } from '@/types';

interface CoverageDeviceTableProps {
  devices: CoverageDevice[];
  // Every active repair type, in display order: offered ones are marked per device
  serviceTemplates: CoverageSummary['serviceTemplates'];
  isLoading: boolean;
}

/** One page of devices: the repair types each offers and lacks, and its pages. */
export function CoverageDeviceTable({ devices, serviceTemplates, isLoading }: CoverageDeviceTableProps) {
  if (!isLoading && devices.length === 0) {
    return <p className="py-8 text-center text-sm text-gray-500">No devices match</p>;
  }

  return (
    <div className={`overflow-x-auto ${isLoading ? 'opacity-50' : ''}`}>
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs font-medium uppercase text-gray-500">
            <th className="py-2 pr-4">Device</th>
            <th className="py-2 pr-4">Brand</th>
            <th className="py-2 pr-4">Repair types</th>
            <th className="py-2">Pages</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {devices.map((device) => {
            const offered = new Set(device.serviceTemplateIds);
            return (
              <tr key={device.id} className="align-top">
                <td className="py-2 pr-4">
                  <p className="font-medium text-gray-900">{device.name}</p>
                  <p className="text-xs text-gray-500">/{device.slug}</p>
                </td>
                <td className="py-2 pr-4 text-gray-700">{device.rootName ?? '—'}</td>
                <td className="py-2 pr-4">
                  {offered.size === 0 ? (
                    <span className="text-xs text-red-600">No repairs</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {serviceTemplates.map((template) =>
                        offered.has(template.id) ? (
                          <span key={template.id} className="rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-700">
                            {template.name}
                          </span>
                        ) : (
                          <span
                            key={template.id}
                            className="rounded border border-dashed border-gray-300 px-1.5 py-0.5 text-xs text-gray-400"
                            title="Not offered"
                          >
                            {template.name}
                          </span>
                        ),
                      )}
                    </div>
                  )}
                </td>
                <td className="py-2">
                  {device.pages.length === 0 ? (
                    <span className="text-xs text-gray-400">—</span>
                  ) : (
                    <ul className="space-y-0.5">
                      {device.pages.map((page) => (
                        <li key={page.id} className={`text-xs ${page.isActive ? 'text-gray-700' : 'text-gray-400 line-through'}`}>
                          {page.name}
                          {page.nodeType && <span className="ml-1 text-gray-400">({page.nodeType})</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
