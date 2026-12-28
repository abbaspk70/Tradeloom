'use client';

import React from 'react';
import type { Node, Entity, NodeGroup } from '@/types';
import { Button, Thumbnail } from '@/components/ui';
import { safeHtml } from '@/lib/safe-html';

interface NodeDetailsProps {
  node: Node;
  childCount: number;
  entity?: Entity | null;
  nodeGroup?: NodeGroup | null;
  onEdit: () => void;
  onDelete: () => void;
  onAddChild: () => void;
}

export function NodeDetails({ node, childCount, entity, nodeGroup, onEdit, onDelete, onAddChild }: NodeDetailsProps) {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          {node.image ? (
            <Thumbnail src={node.image} alt={node.imageAltText || node.name} size={64} className="w-16 h-16 rounded-lg object-cover" />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center">
              <svg className="w-8 h-8 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
          )}
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{node.name}</h2>
            <p className="text-sm text-gray-500">/{node.slug}</p>
            {node.title && <p className="text-sm text-gray-600 mt-1">{node.title}</p>}
          </div>
        </div>
        <div className="flex gap-2">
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

      {/* Status badges */}
      <div className="flex flex-wrap gap-2">
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${node.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
          {node.isActive ? 'Active' : 'Inactive'}
        </span>
        {node.isMenuItem && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
            Menu Item
          </span>
        )}
        {node.isPrimary && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
            Primary
          </span>
        )}
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">Position</dt>
          <dd className="mt-1 text-sm text-gray-900">{node.position}</dd>
        </div>
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">Children</dt>
          <dd className="mt-1 text-sm text-gray-900">{childCount}</dd>
        </div>
        {entity && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">Entity</dt>
            <dd className="mt-1 text-sm text-gray-900">{entity.name}</dd>
          </div>
        )}
        {nodeGroup && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">Page Group</dt>
            <dd className="mt-1 text-sm text-gray-900">{nodeGroup.name}</dd>
          </div>
        )}
      </div>

      {/* Short Description */}
      {node.shortDescription && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">Short Description</h3>
          <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-4">{node.shortDescription}</p>
        </div>
      )}

      {/* Description HTML */}
      {node.descriptionHtml && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">Description</h3>
          <div 
            className="prose prose-sm max-w-none bg-gray-50 rounded-lg p-4"
            dangerouslySetInnerHTML={{ __html: safeHtml(node.descriptionHtml) }}
          />
        </div>
      )}

      {/* SEO */}
      {(node.seoTitle || node.seoDescription) && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">SEO</h3>
          <div className="bg-gray-50 rounded-lg p-4 space-y-2">
            {node.seoTitle && (
              <div>
                <span className="text-xs text-gray-500">Title:</span>
                <p className="text-sm text-gray-900">{node.seoTitle}</p>
              </div>
            )}
            {node.seoDescription && (
              <div>
                <span className="text-xs text-gray-500">Description:</span>
                <p className="text-sm text-gray-600">{node.seoDescription}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Timestamps */}
      {(node.createdAt || node.updatedAt) && (
        <div className="grid grid-cols-2 gap-4">
          {node.createdAt && (
            <div className="bg-gray-50 rounded-lg p-4">
              <dt className="text-sm font-medium text-gray-500">Created</dt>
              <dd className="mt-1 text-sm text-gray-900">{new Date(node.createdAt).toLocaleDateString()}</dd>
            </div>
          )}
          {node.updatedAt && (
            <div className="bg-gray-50 rounded-lg p-4">
              <dt className="text-sm font-medium text-gray-500">Updated</dt>
              <dd className="mt-1 text-sm text-gray-900">{new Date(node.updatedAt).toLocaleDateString()}</dd>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

