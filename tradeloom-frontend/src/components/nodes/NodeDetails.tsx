'use client';

import React from 'react';
import { useTranslations } from 'use-intl';
import type { Node, Entity, NodeGroup } from '@/types';
import { Button, Thumbnail } from '@/components/legacy';
import { safeHtml } from '@/lib/safe-html';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';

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
  const t = useTranslations('pages.details');
  const tk = useTranslations('catalog');
  const localeTag = useLocaleTag();
  const day = (iso: string) => new Date(iso).toLocaleDateString(localeTag, { timeZone: SHOP_TIME_ZONE });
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
            {t('addChild')}
          </Button>
          <Button variant="secondary" size="sm" onClick={onEdit}>
            {tk('edit')}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete}>
            {tk('delete')}
          </Button>
        </div>
      </div>

      {/* Status badges */}
      <div className="flex flex-wrap gap-2">
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${node.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
          {node.isActive ? tk('active') : tk('inactive')}
        </span>
        {node.isMenuItem && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
            {t('menuItem')}
          </span>
        )}
        {node.isPrimary && (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
            {t('primary')}
          </span>
        )}
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">{t('position')}</dt>
          <dd className="mt-1 text-sm text-gray-900">{node.position}</dd>
        </div>
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">{t('children')}</dt>
          <dd className="mt-1 text-sm text-gray-900">{childCount}</dd>
        </div>
        {entity && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">{t('entity')}</dt>
            <dd className="mt-1 text-sm text-gray-900">{entity.name}</dd>
          </div>
        )}
        {nodeGroup && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">{t('group')}</dt>
            <dd className="mt-1 text-sm text-gray-900">{nodeGroup.name}</dd>
          </div>
        )}
      </div>

      {/* Short Description */}
      {node.shortDescription && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">{t('shortDescription')}</h3>
          <p className="text-sm text-gray-600 bg-gray-50 rounded-lg p-4">{node.shortDescription}</p>
        </div>
      )}

      {/* Description HTML */}
      {node.descriptionHtml && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">{t('description')}</h3>
          <div 
            className="prose prose-sm max-w-none bg-gray-50 rounded-lg p-4"
            dangerouslySetInnerHTML={{ __html: safeHtml(node.descriptionHtml) }}
          />
        </div>
      )}

      {/* SEO */}
      {(node.seoTitle || node.seoDescription) && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">{t('seo')}</h3>
          <div className="bg-gray-50 rounded-lg p-4 space-y-2">
            {node.seoTitle && (
              <div>
                <span className="text-xs text-gray-500">{t('seoTitle')}</span>
                <p className="text-sm text-gray-900">{node.seoTitle}</p>
              </div>
            )}
            {node.seoDescription && (
              <div>
                <span className="text-xs text-gray-500">{t('seoDescription')}</span>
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
              <dt className="text-sm font-medium text-gray-500">{t('created')}</dt>
              <dd className="mt-1 text-sm text-gray-900">{day(node.createdAt)}</dd>
            </div>
          )}
          {node.updatedAt && (
            <div className="bg-gray-50 rounded-lg p-4">
              <dt className="text-sm font-medium text-gray-500">{t('updated')}</dt>
              <dd className="mt-1 text-sm text-gray-900">{day(node.updatedAt)}</dd>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

