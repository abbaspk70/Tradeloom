'use client';

import { useState } from 'react';
import { chatApi, ApiError } from '@/lib/api';
import { parseCSV } from '@/lib/csv';
import type { ChatSimpleServiceImportResult, SaveChatSimpleServiceData } from '@/types';
import { Button, Modal } from '@/components/ui';
import { readSimpleServiceCsv } from './simple-service-csv';

const ACTION_LABELS: Record<ChatSimpleServiceImportResult['rows'][number]['action'], string> = {
  create: 'New',
  update: 'Changed',
  unchanged: 'No change',
};

type Step =
  | { kind: 'choose' }
  | { kind: 'errors'; errors: string[] }
  | { kind: 'preview'; rows: SaveChatSimpleServiceData[]; result: ChatSimpleServiceImportResult };

/**
 * Import CSV for a chat-only shop's services (docs/design/onboarding.md OB3): the file is
 * checked here, the server's dry run shows what changes, and only Import writes.
 */
export function ChatSimpleServicesImportModal({
  isOpen,
  onClose,
  getToken,
  onImported,
}: {
  isOpen: boolean;
  onClose: () => void;
  getToken: () => string | null;
  onImported: (result: ChatSimpleServiceImportResult) => void;
}) {
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [busy, setBusy] = useState(false);

  const close = () => {
    setStep({ kind: 'choose' });
    onClose();
  };
  const failed = (err: unknown) =>
    setStep({ kind: 'errors', errors: [err instanceof ApiError || err instanceof Error ? err.message : 'The file could not be read'] });

  const choose = async (file: File | undefined) => {
    const token = getToken();
    if (!file || !token) return;
    setBusy(true);
    try {
      const { rows, errors } = readSimpleServiceCsv(parseCSV(await file.text()));
      if (errors.length > 0) {
        setStep({ kind: 'errors', errors });
        return;
      }
      const result = await chatApi.importSimpleServices(token, { rows, dryRun: true });
      setStep({ kind: 'preview', rows, result });
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    const token = getToken();
    if (step.kind !== 'preview' || !token) return;
    setBusy(true);
    try {
      const result = await chatApi.importSimpleServices(token, { rows: step.rows, dryRun: false });
      setStep({ kind: 'choose' });
      onImported(result);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(false);
    }
  };

  const changes = step.kind === 'preview' ? step.result.created + step.result.updated : 0;
  return (
    <Modal isOpen={isOpen} onClose={close} title="Import services from a CSV file" size="2xl">
      <div className="space-y-4 text-sm">
        <p className="text-gray-700">
          One service per row, with the columns <span className="font-medium">Service, Price, From price, Time, Description, Link</span>{' '}
          (only Service is needed; Export CSV gives you a file to start from). A service with the same name is updated, the rest are
          added, and nothing is removed. Each row is the whole service: an empty cell clears that field.
        </p>
        <label className="block">
          <span className="sr-only">CSV file</span>
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="block text-sm"
          />
        </label>
        {busy && <p className="text-gray-500">Checking…</p>}
        {step.kind === 'errors' && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-700">
            <p className="font-medium">Nothing was imported. Fix the file and choose it again:</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {step.errors.slice(0, 20).map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
            {step.errors.length > 20 && <p className="mt-2">…and {step.errors.length - 20} more</p>}
          </div>
        )}
        {step.kind === 'preview' && (
          <>
            <p className="font-medium text-gray-900">
              {step.result.created} new, {step.result.updated} changed, {step.result.unchanged} without changes
            </p>
            <div className="max-h-72 overflow-y-auto rounded-md border border-gray-200">
              <table className="min-w-full divide-y divide-gray-100">
                <tbody className="divide-y divide-gray-100">
                  {step.result.rows.map((row) => (
                    <tr key={row.name}>
                      <td className="px-3 py-1.5 text-gray-900">{row.name}</td>
                      <td className={`px-3 py-1.5 text-right ${row.action === 'unchanged' ? 'text-gray-400' : 'text-gray-700'}`}>
                        {ACTION_LABELS[row.action]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={() => void apply()} disabled={busy || changes === 0}>
                {changes === 0 ? 'Nothing to import' : `Import ${changes === 1 ? 'one service' : `${changes} services`}`}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
