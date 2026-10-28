'use client';

import React from 'react';
import type { EntityTreeNode } from '@/types';
import { Button } from '@/components/ui';

interface EntityDetailsProps {
  entity: EntityTreeNode;
  onEdit: () => void;
  onDelete: () => void;
  onAddChild: () => void;
  onManageAttributes?: () => void;
}

export function EntityDetails({ entity, onEdit, onDelete, onAddChild, onManageAttributes }: EntityDetailsProps) {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          {entity.image ? (
            <img src={entity.image} alt={entity.name} className="w-16 h-16 rounded-lg object-cover" />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center">
              <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
              </svg>
            </div>
          )}
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{entity.name}</h2>
            <p className="text-sm text-gray-500">/{entity.slug}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {onManageAttributes && (
            <Button variant="secondary" size="sm" onClick={onManageAttributes}>
              Attributes
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onAddChild}>
            Add Child
          </Button>
          <Button variant="secondary" size="sm" onClick={onEdit}>
            Edit
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>

      {/* Details */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">Position</dt>
          <dd className="mt-1 text-sm text-gray-900">{entity.position}</dd>
        </div>
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">Children</dt>
          <dd className="mt-1 text-sm text-gray-900">{entity.children?.length || 0}</dd>
        </div>
        {entity.createdAt && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">Created</dt>
            <dd className="mt-1 text-sm text-gray-900">
              {new Date(entity.createdAt).toLocaleDateString()}
            </dd>
          </div>
        )}
        {entity.updatedAt && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">Updated</dt>
            <dd className="mt-1 text-sm text-gray-900">
              {new Date(entity.updatedAt).toLocaleDateString()}
            </dd>
          </div>
        )}
      </div>

      {/* Metadata */}
      {entity.metadata && Object.keys(entity.metadata).length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">Metadata</h3>
          <div className="bg-gray-50 rounded-lg p-4">
            <pre className="text-sm text-gray-700 overflow-auto">
              {JSON.stringify(entity.metadata, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* Children List */}
      {entity.children && entity.children.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">
            Children ({entity.children.length})
          </h3>
          <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg">
            {entity.children.map((child) => (
              <li key={child.id} className="px-4 py-3 flex items-center gap-3">
                {child.image ? (
                  <img src={child.image} alt={child.name} className="w-8 h-8 rounded" />
                ) : (
                  <div className="w-8 h-8 rounded bg-gray-100 flex items-center justify-center">
                    <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                    </svg>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{child.name}</p>
                  <p className="text-xs text-gray-500">/{child.slug}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

