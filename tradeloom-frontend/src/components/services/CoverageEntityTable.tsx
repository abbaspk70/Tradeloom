'use client';

import type { CoverageEntity, CoverageSummary } from '@/types';

interface CoverageEntityTableProps {
  entities: CoverageEntity[];
  // Every active service type, in display order: offered ones are marked per entity
  serviceTemplates: CoverageSummary['serviceTemplates'];
  // Column heading for the top-level entity (its entity type's label, e.g. "Brand")
  rootLabel: string;
  isLoading: boolean;
}

/** One page of entities: the service types each offers and lacks, and its pages. */
export function CoverageEntityTable({ entities, serviceTemplates, rootLabel, isLoading }: CoverageEntityTableProps) {
  if (!isLoading && entities.length === 0) {
    return <p className="py-8 text-center text-sm text-gray-500">No entities match</p>;
  }

  return (
    <div className={`overflow-x-auto ${isLoading ? 'opacity-50' : ''}`}>
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs font-medium uppercase text-gray-500">
            <th className="py-2 pr-4">Entity</th>
            <th className="py-2 pr-4">{rootLabel}</th>
            <th className="py-2 pr-4">Service types</th>
            <th className="py-2">Pages</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {entities.map((entity) => {
            const offered = new Set(entity.serviceTemplateIds);
            return (
              <tr key={entity.id} className="align-top">
                <td className="py-2 pr-4">
                  <p className="font-medium text-gray-900">{entity.name}</p>
                  <p className="text-xs text-gray-500">/{entity.slug}</p>
                </td>
                <td className="py-2 pr-4 text-gray-700">{entity.rootName ?? '—'}</td>
                <td className="py-2 pr-4">
                  {offered.size === 0 ? (
                    <span className="text-xs text-red-600">No services</span>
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
                  {entity.pages.length === 0 ? (
                    <span className="text-xs text-gray-400">—</span>
                  ) : (
                    <ul className="space-y-0.5">
                      {entity.pages.map((page) => (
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
