'use client';

import type { UseMutationResult } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/toast';
import { contractText } from '@/lib/api/error-text';
import { parseCSV } from '@/lib/csv';
import type { ChatSimpleServiceImportResult, ImportChatSimpleServicesData, SaveChatSimpleServiceData } from '@/types';
import { SIMPLE_SERVICE_COLUMNS, readSimpleServiceCsv, type SimpleServiceCsvProblem } from './simple-service-csv';

type Step =
  | { kind: 'choose' }
  | { kind: 'errors'; errors: string[] }
  | { kind: 'preview'; rows: SaveChatSimpleServiceData[]; result: ChatSimpleServiceImportResult };

type RowAction = ChatSimpleServiceImportResult['rows'][number]['action'];
const ACTION_TONES: Record<RowAction, BadgeTone> = { create: 'success', update: 'accent', unchanged: 'neutral', remove: 'destructive' };

// The errors shown at once; the rest are counted
const SHOWN_ERRORS = 20;

export type ServicesImporter = UseMutationResult<ChatSimpleServiceImportResult, Error, ImportChatSimpleServicesData>;

/**
 * Import CSV for a chat-only shop's services (docs/design/onboarding.md OB3): the file is
 * checked here, the server's dry run shows what changes, and only Import writes; removing the
 * services the file leaves out is off by default and asked again before it happens. The
 * import runs through `importer`: the shop's own (useImportSimpleServices) or a demo's, from
 * the owner area (useImportDemoServices).
 */
export function ChatSimpleServicesImportDialog({ open, onOpenChange, importer }: { open: boolean; onOpenChange: (open: boolean) => void; importer: ServicesImporter }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Its state goes with the dialog: opened again, it starts over */}
      <DialogContent className="sm:max-w-2xl">{open && <ImportSteps importer={importer} onDone={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  );
}

/** A problem in a services file in the reader's language (also the price list's, ChatPriceListCard) */
export function useCsvProblemText(): (found: SimpleServiceCsvProblem) => string {
  const ti = useTranslations('chat.simpleServices.import');
  return (found) => {
    switch (found.problem) {
      case 'noServiceColumn':
      case 'noServices':
        return ti(`problems.${found.problem}`);
      case 'notANumber':
      case 'notYesNo':
        return ti(`problems.${found.problem}`, { row: found.row, value: found.value });
      case 'needsHttps':
      case 'isEmpty':
        return ti(`problems.${found.problem}`, { row: found.row, column: found.column });
      case 'invalid':
        return ti('problems.invalid', { row: found.row, column: found.column, message: contractText(found.message) });
    }
  };
}

function ImportSteps({ importer, onDone }: { importer: ServicesImporter; onDone: () => void }) {
  const t = useTranslations('chat.simpleServices');
  const ti = useTranslations('chat.simpleServices.import');
  const tc = useTranslations('common');
  const fileId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  // The file becomes the list: services it does not name are removed (off by default)
  const [removeMissing, setRemoveMissing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const busy = importer.isPending;

  const failed = (err: unknown) => setStep({ kind: 'errors', errors: [err instanceof Error ? err.message : ti('readFailed')] });

  const problemText = useCsvProblemText();

  // The server's dry run: what the file would add, change and (when asked) remove
  const preview = (rows: SaveChatSimpleServiceData[], remove: boolean) =>
    importer.mutate({ rows, removeMissing: remove, dryRun: true }, { onSuccess: (result) => setStep({ kind: 'preview', rows, result }), onError: failed });

  const choose = (file: File | undefined) => {
    if (!file) return;
    file
      .text()
      .then((text) => {
        const { rows, errors } = readSimpleServiceCsv(parseCSV(text));
        if (errors.length > 0) setStep({ kind: 'errors', errors: errors.map(problemText) });
        else preview(rows, removeMissing);
      })
      .catch(failed);
  };

  const toggleRemove = (remove: boolean) => {
    setRemoveMissing(remove);
    if (step.kind === 'preview') preview(step.rows, remove);
  };

  const apply = () => {
    if (step.kind !== 'preview') return;
    importer.mutate(
      { rows: step.rows, removeMissing, dryRun: false },
      {
        onSuccess: (result) => {
          toast.success(t('imported', { created: result.created, updated: result.updated, removed: result.removed }));
          onDone();
        },
        onError: (err) => {
          setConfirming(false);
          failed(err);
        },
      },
    );
  };

  const changes = step.kind === 'preview' ? step.result.created + step.result.updated + step.result.removed : 0;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{ti('title')}</DialogTitle>
        <DialogDescription>
          {ti.rich('intro', {
            columns: SIMPLE_SERVICE_COLUMNS.map((column) => column.label).join(', '),
            strong: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
          })}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4 text-sm">
        <div className="flex items-start gap-2">
          <Checkbox id={`${fileId}-remove`} className="mt-0.5" checked={removeMissing} disabled={busy} onCheckedChange={(checked) => toggleRemove(checked === true)} />
          <Label htmlFor={`${fileId}-remove`} className="font-normal">
            {ti.rich('removeMissing', { muted: (chunks) => <span className="text-muted-foreground">{chunks}</span> })}
          </Label>
        </div>
        <div>
          <Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
            <Upload aria-hidden="true" />
            {ti('chooseFile')}
          </Button>
          {/* The browser's own file field would show its words in its language: the button opens it */}
          <Input
            ref={fileInput}
            type="file"
            className="hidden"
            tabIndex={-1}
            aria-label={ti('file')}
            accept=".csv,text/csv"
            disabled={busy}
            onChange={(event) => {
              choose(event.target.files?.[0]);
              // Choosing the same file again (after fixing it) must read it again
              event.target.value = '';
            }}
          />
        </div>
        {busy && <p className="text-muted-foreground" role="status">{ti('checking')}</p>}

        {step.kind === 'errors' && (
          <div role="alert" className="rounded-lg bg-destructive-soft px-4 py-3 text-destructive">
            <p className="font-medium">{ti('nothingImported')}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {step.errors.slice(0, SHOWN_ERRORS).map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
            {step.errors.length > SHOWN_ERRORS && <p className="mt-2">{ti('more', { count: step.errors.length - SHOWN_ERRORS })}</p>}
          </div>
        )}

        {step.kind === 'preview' && (
          <>
            <p className="font-medium">
              {ti('summary', { created: step.result.created, updated: step.result.updated, unchanged: step.result.unchanged })}
              {step.result.removed > 0 && <span className="text-destructive">{ti('summaryRemoved', { removed: step.result.removed })}</span>}
            </p>
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border" aria-label={ti('previewLabel')}>
              {step.result.rows.map((row) => (
                <li key={`${row.action}:${row.name}`} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className={row.action === 'unchanged' ? 'text-muted-foreground' : undefined}>{row.name}</span>
                  <Badge tone={ACTION_TONES[row.action]}>{ti(`actions.${row.action}`)}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onDone} disabled={busy}>
          {tc('cancel')}
        </Button>
        {step.kind === 'preview' && (
          <Button
            variant={step.result.removed > 0 ? 'destructive' : 'default'}
            loading={busy}
            disabled={changes === 0}
            onClick={() => (step.result.removed > 0 ? setConfirming(true) : apply())}
          >
            {changes === 0 ? ti('nothingToImport') : step.result.removed > 0 ? ti('importAndRemove') : ti('importCount', { count: changes })}
          </Button>
        )}
      </DialogFooter>

      {step.kind === 'preview' && (
        <AlertDialog open={confirming} onOpenChange={setConfirming}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{ti('confirmRemoveTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{ti('confirmRemove', { count: step.result.removed })}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>{tc('cancel')}</AlertDialogCancel>
              <AlertDialogAction
                destructive
                disabled={busy}
                onClick={(event) => {
                  event.preventDefault();
                  apply();
                }}
              >
                {ti('importAndRemove')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
