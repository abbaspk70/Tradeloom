'use client';

import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';

/**
 * A settings form's foot: its Save button, and while there are unsaved changes a note beside it.
 * A person who may only read the form (Staff) sees why instead.
 */
export function SaveBar({ unsaved, saving, label, readOnly }: { unsaved: boolean; saving: boolean; label?: string; readOnly?: string }) {
  const t = useTranslations('settings');
  const tc = useTranslations('common');
  if (readOnly) return <p className="text-sm text-muted-foreground">{readOnly}</p>;
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
      {unsaved && <p className="text-sm text-muted-foreground">{t('unsaved')}</p>}
      <Button type="submit" loading={saving}>
        {label ?? tc('save')}
      </Button>
    </div>
  );
}
