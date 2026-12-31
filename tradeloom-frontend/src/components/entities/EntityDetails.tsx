'use client';

import React from 'react';
import type { EntityTreeNode } from '@/types';
import { useTranslations } from 'use-intl';
import { Button, Thumbnail } from '@/components/legacy';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { SHOP_TIME_ZONE } from '@/lib/shop-time';

interface EntityDetailsProps {
  entity: EntityTreeNode;
  onEdit: () => void;
  onDelete: () => void;
  onAddChild: () => void;
  onManageAttributes?: () => void;
}

export function EntityDetails({ entity, onEdit, onDelete, onAddChild, onManageAttributes }: EntityDetailsProps) {
  const t = useTranslations('entities.details');
  const localeTag = useLocaleTag();
  const day = (iso: string) => new Date(iso).toLocaleDateString(localeTag, { timeZone: SHOP_TIME_ZONE });
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          {entity.image ? (
            <Thumbnail src={entity.image} alt={entity.imageAltText || entity.name} size={64} className="w-16 h-16 rounded-lg object-cover" />
          ) : (
            <div className="w-16 h-16 rounded-lg bg-gray-100 flex items-center justify-center">
              <svg className="w-8 h-8 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
              {t('attributes')}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onAddChild}>
            {t('addChild')}
          </Button>
          <Button variant="secondary" size="sm" onClick={onEdit}>
            {t('edit')}
          </Button>
          <Button variant="danger" size="sm" onClick={onDelete}>
            {t('delete')}
          </Button>
        </div>
      </div>

      {/* Details */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">{t('position')}</dt>
          <dd className="mt-1 text-sm text-gray-900">{entity.position}</dd>
        </div>
        <div className="bg-gray-50 rounded-lg p-4">
          <dt className="text-sm font-medium text-gray-500">{t('children')}</dt>
          <dd className="mt-1 text-sm text-gray-900">{entity.children?.length || 0}</dd>
        </div>
        {entity.createdAt && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">{t('created')}</dt>
            <dd className="mt-1 text-sm text-gray-900">
              {day(entity.createdAt)}
            </dd>
          </div>
        )}
        {entity.updatedAt && (
          <div className="bg-gray-50 rounded-lg p-4">
            <dt className="text-sm font-medium text-gray-500">{t('updated')}</dt>
            <dd className="mt-1 text-sm text-gray-900">
              {day(entity.updatedAt)}
            </dd>
          </div>
        )}
      </div>


      {/* Children List */}
      {entity.children && entity.children.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-900 mb-2">
            {t('childrenCount', { count: entity.children.length })}
          </h3>
          <ul className="divide-y divide-gray-200 border border-gray-200 rounded-lg">
            {entity.children.map((child) => (
              <li key={child.id} className="px-4 py-3 flex items-center gap-3">
                {child.image ? (
                  <Thumbnail src={child.image} alt={child.name} size={32} className="w-8 h-8 rounded object-cover" />
                ) : (
                  <div className="w-8 h-8 rounded bg-gray-100 flex items-center justify-center">
                    <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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

