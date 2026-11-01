'use client';

import { useState } from 'react';
import { Button, Modal } from '@/components/ui';
import type { BulkUpdateServicesData, PartAvailability } from '@/types';
import { PART_AVAILABILITY_OPTIONS, toOptionalInt } from './part-availability';

type ServiceChanges = BulkUpdateServicesData['data'];

interface BulkEditServicesModalProps {
  /** How many services the change applies to, and how they were chosen. */
  count: number;
  scopeLabel: string;
  onClose: () => void;
  onApply: (changes: ServiceChanges) => Promise<void>;
}

const fieldClass =
  'block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm';

/**
 * The same repair-detail change for many services. Every field starts as "don't
 * change"; only the fields set are sent. Mount it when opening, so it starts empty.
 */
export function BulkEditServicesModal({ count, scopeLabel, onClose, onApply }: BulkEditServicesModalProps) {
  const [availability, setAvailability] = useState<PartAvailability | ''>('');
  const [leadTimeDays, setLeadTimeDays] = useState('');
  const [durationMode, setDurationMode] = useState<'keep' | 'set' | 'clear'>('keep');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changes: ServiceChanges = {
    ...(availability && { availability }),
    // The lead time belongs to "ordered on demand"; empty clears it
    ...(availability === 'order' && { leadTimeDays: toOptionalInt(leadTimeDays) }),
    ...(durationMode === 'set' && toOptionalInt(durationMinutes) != null && {
      durationMinutes: toOptionalInt(durationMinutes),
    }),
    ...(durationMode === 'clear' && { durationMinutes: null }),
  };
  const hasChanges = Object.keys(changes).length > 0;

  const apply = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onApply(changes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update services');
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title={`Edit ${count.toLocaleString()} services`} size="lg">
      <div className="space-y-5">
        <p className="text-sm text-gray-600">
          Applies to {scopeLabel}. Fields left on &quot;Don&apos;t change&quot; keep each service&apos;s own value.
        </p>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Part availability</label>
            <select
              value={availability}
              onChange={(e) => setAvailability(e.target.value as PartAvailability | '')}
              className={fieldClass}
            >
              <option value="">Don&apos;t change</option>
              {PART_AVAILABILITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>
          {availability === 'order' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Lead time (days)</label>
              <input
                type="number"
                min={0}
                max={365}
                value={leadTimeDays}
                onChange={(e) => setLeadTimeDays(e.target.value)}
                className={fieldClass}
                placeholder="Not shown"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Repair time</label>
            <select
              value={durationMode}
              onChange={(e) => setDurationMode(e.target.value as 'keep' | 'set' | 'clear')}
              className={fieldClass}
            >
              <option value="keep">Don&apos;t change</option>
              <option value="set">Set to…</option>
              <option value="clear">Use the template&apos;s</option>
            </select>
          </div>
          {durationMode === 'set' && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Minutes</label>
              <input
                type="number"
                min={1}
                max={43200}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className={fieldClass}
                placeholder="60"
              />
            </div>
          )}
        </div>

        {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">{error}</div>}

        <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={apply} disabled={!hasChanges || isSaving} isLoading={isSaving}>
            Apply to {count.toLocaleString()} services
          </Button>
        </div>
      </div>
    </Modal>
  );
}
