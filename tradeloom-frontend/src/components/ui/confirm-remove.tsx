'use client';

import { useState } from 'react';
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
  AlertDialogTrigger,
} from './alert-dialog';
import { Button } from './button';
import { toast } from './toast';

interface ConfirmRemoveProps {
  /** The button's text, also the confirming one */
  label: string;
  /** The button's accessible name when the label alone does not say what goes ("Remove" in a list) */
  ariaLabel?: string;
  title: string;
  description: string;
  /** Removes; the question closes when it is done, an error stays a toast */
  onConfirm: () => Promise<unknown>;
  done: string;
  failed: string;
  disabled?: boolean;
}

/** Remove through a question (ui-rules.md → 8): a row's Remove, Cancel or Revoke; the question closes when it is done */
export function ConfirmRemove({ label, ariaLabel, title, description, onConfirm, done, failed, disabled }: ConfirmRemoveProps) {
  const t = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" className="text-destructive" disabled={disabled} aria-label={ariaLabel}>
          {label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            destructive
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              setBusy(true);
              onConfirm()
                .then(() => {
                  setOpen(false);
                  toast.success(done);
                })
                .catch((error: unknown) => toast.error(error instanceof Error ? error.message : failed))
                .finally(() => setBusy(false));
            }}
          >
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
