'use client';

import { useTranslations } from 'use-intl';
import { Button, Modal } from '@/components/legacy';
import type { AttributeImportResult } from '@/types';
import { importErrorText } from '@/lib/api/error-text';

// A long value list is shortened on screen; the import takes all of it
const VALUES_SHOWN = 12;

interface AttributeImportModalProps {
  // The server's plan (a dry run), or its answer when the import found errors
  plan: AttributeImportResult | null;
  // The spreadsheet row of each import row (header is row 1)
  lines: number[];
  isImporting: boolean;
  onImport: () => void;
  onClose: () => void;
}

/** What an attribute CSV adds, checked by the server, before anything is written */
export function AttributeImportModal({ plan, lines, isImporting, onImport, onClose }: AttributeImportModalProps) {
  const t = useTranslations('entityAttributes.import');
  const tc = useTranslations('common');
  if (!plan) return null;
  const nothingToAdd = plan.createdAttributes === 0 && plan.createdValues === 0;
  const hasErrors = plan.errors.length > 0;

  return (
    <Modal isOpen onClose={onClose} title={t('title')} size="3xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-700">
          {t.rich('adds', {
            attributes: plan.createdAttributes,
            values: plan.createdValues,
            strong: (chunks) => <strong>{chunks}</strong>,
          })}
        </p>

        {hasErrors && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
            <p className="font-medium mb-1">{t('fixFirst')}</p>
            <ul className="list-disc pl-5 space-y-0.5 max-h-48 overflow-y-auto">
              {plan.errors.map((error, index) => (
                <li key={index}>
                  {t('row', { row: lines[error.row - 1] ?? error.row, error: importErrorText(error.error) })}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="max-h-[50vh] overflow-y-auto border border-gray-200 rounded-lg divide-y divide-gray-100">
          {plan.attributes.map((attribute) => (
            <div key={attribute.key} className="px-4 py-3 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-medium text-gray-900">{attribute.name}</span>
                <span className="text-gray-500">{attribute.key}</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded ${attribute.isNew ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                >
                  {attribute.isNew ? t('new') : t('exists')}
                </span>
              </div>
              <p className="text-gray-600 mt-1">
                {attribute.newValues.length === 0
                  ? t('noNewValues')
                  : t(attribute.newValues.length > VALUES_SHOWN ? 'newValuesMore' : 'newValues', {
                      count: attribute.newValues.length,
                      values: attribute.newValues
                        .slice(0, VALUES_SHOWN)
                        .map((value) => value.label)
                        .join(', '),
                      more: attribute.newValues.length - VALUES_SHOWN,
                    })}
                {attribute.existingValues > 0 && t('already', { count: attribute.existingValues })}
              </p>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {tc('cancel')}
          </Button>
          <Button type="button" onClick={onImport} disabled={isImporting || hasErrors || nothingToAdd}>
            {isImporting ? t('importing') : t('import')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
