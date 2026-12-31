'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { EMAIL_BODY_MAX_LENGTH, EMAIL_PLACEHOLDERS, EMAIL_SUBJECT_MAX_LENGTH } from '@tradeloom/contracts';
import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadFailed } from '@/components/ui/load-failed';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import type { EmailKind, EmailPreview, EmailTemplate } from '@/types';
import { emailFormSchema, insertPlaceholder, placeholderMessage, type EmailForm } from './email-placeholders';
import { useEmailPreview, useEmailTemplates, useSaveEmailTemplate } from './use-settings-tools';

/**
 * The texts of the emails Tradeloom sends for the shop: one subject and text per email, with
 * placeholders. Tradeloom keeps the layout, the shop's name on top and the footer (Business).
 * Admins change them; everyone can preview.
 */
export function EmailTemplatesTab({ canEdit }: { canEdit: boolean }) {
  const t = useTranslations('settings.emails');
  const templates = useEmailTemplates();
  const [chosen, setChosen] = useState<EmailKind | null>(null);
  const list = templates.data;
  const current = list?.find((template) => template.kind === chosen) ?? list?.[0];

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      {templates.isError && !list ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void templates.refetch()} />
      ) : !list || !current ? (
        <Skeleton className="h-[36rem]" aria-hidden="true" />
      ) : (
        // A new form for another email, and once a save or reset changes this one
        <EmailEditor key={`${current.kind}-${current.updatedAt ?? 'default'}`} template={current} templates={list} onChoose={setChosen} canEdit={canEdit} />
      )}
    </Card>
  );
}

interface EmailEditorProps {
  template: EmailTemplate;
  templates: EmailTemplate[];
  onChoose: (kind: EmailKind) => void;
  canEdit: boolean;
}

function EmailEditor({ template, templates, onChoose, canEdit }: EmailEditorProps) {
  const t = useTranslations('settings.emails');
  const tc = useTranslations('common');
  const locale = useLocaleTag();
  const { kind } = template;
  const schema = useMemo(() => emailFormSchema(kind, (names) => t('unknown', { names })), [kind, t]);
  const form = useForm<EmailForm>({ resolver: zodResolver(schema), mode: 'onChange', defaultValues: { subject: template.subject, body: template.body } });
  const save = useSaveEmailTemplate();
  const preview = useEmailPreview();
  const [shown, setShown] = useState<EmailPreview | null>(null);
  const [leavingFor, setLeavingFor] = useState<EmailKind | null>(null);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const unsaved = form.formState.isDirty;
  useLeaveGuard(unsaved);

  const choose = (next: string) => {
    if (next === kind) return;
    if (unsaved) setLeavingFor(next as EmailKind);
    else onChoose(next as EmailKind);
  };

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      // The saved text replaces the form (its key is the text's updatedAt)
      await save.mutateAsync({ kind, data: values });
      toast.success(t('saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
    }
  });

  const showPreview = form.handleSubmit(async (values) => {
    setError('');
    try {
      setShown(await preview.mutateAsync({ kind, data: values }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
    }
  });

  const reset = () =>
    save.mutate(
      { kind, data: null },
      {
        onSuccess: () => {
          setResetting(false);
          toast.success(t('resetDone'));
        },
        onError: (err) => toast.error(err instanceof Error ? err.message : t('failed')),
      },
    );

  // A placeholder goes in at the text's cursor, which stays after it
  const insert = (name: string) => {
    const textarea = bodyRef.current;
    const body = form.getValues('body');
    const next = insertPlaceholder(body, textarea?.selectionStart ?? body.length, textarea?.selectionEnd ?? body.length, name);
    form.setValue('body', next.text, { shouldDirty: true, shouldValidate: true });
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const placeholders = Object.keys(EMAIL_PLACEHOLDERS[kind]);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-1.5">
        <Label htmlFor="email-kind">{t('chooseEmail')}</Label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={kind} onValueChange={choose}>
            <SelectTrigger id="email-kind" className="sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {templates.map((item) => (
                <SelectItem key={item.kind} value={item.kind}>
                  {t(`kinds.${item.kind}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Badge tone={template.isDefault ? 'neutral' : 'accent'}>{template.isDefault ? t('defaultBadge') : t('ownBadge')}</Badge>
            {template.isDefault ? t('defaultText') : t('ownText', { time: template.updatedAt ? new Date(template.updatedAt).toLocaleString(locale) : '' })}
          </p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <fieldset disabled={!canEdit} className="flex flex-col gap-5">
            <FormField
              control={form.control}
              name="subject"
              render={({ field }) => (
                <FormItem label={t('subject')}>
                  <Input maxLength={EMAIL_SUBJECT_MAX_LENGTH} {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="body"
              render={({ field }) => (
                <FormItem
                  label={t('text')}
                  description={t.rich('formatHint', {
                    heading: '## ',
                    one: '1.',
                    two: '2.',
                    bold: '**text**',
                    code: (chunks) => <code className="rounded bg-muted px-1 text-foreground">{chunks}</code>,
                  })}
                >
                  <Textarea
                    rows={16}
                    maxLength={EMAIL_BODY_MAX_LENGTH}
                    className="font-mono text-sm"
                    {...field}
                    ref={(element) => {
                      field.ref(element);
                      bodyRef.current = element;
                    }}
                  />
                </FormItem>
              )}
            />
          </fieldset>

          <section aria-labelledby="email-placeholders" className="flex flex-col gap-2">
            <h3 id="email-placeholders" className="text-sm font-medium">
              {t('placeholders')}
            </h3>
            <p className="text-xs text-muted-foreground">{canEdit ? t('placeholdersHintEdit') : t('placeholdersHint')}</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {placeholders.map((name) => (
                <li key={name} className="flex items-start gap-2 text-sm">
                  {canEdit ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="shrink-0 font-mono text-xs"
                      aria-label={t('insertPlaceholder', { placeholder: `{${name}}` })}
                      onClick={() => insert(name)}
                    >
                      {`{${name}}`}
                    </Button>
                  ) : (
                    <code className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{`{${name}}`}</code>
                  )}
                  <span className="pt-1 text-xs text-muted-foreground">{t(placeholderMessage(kind, name) as Parameters<typeof t>[0])}</span>
                </li>
              ))}
            </ul>
          </section>

          <FormError>{error}</FormError>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            {unsaved && <p className="text-sm text-muted-foreground sm:mr-auto">{t('unsaved')}</p>}
            {canEdit && !template.isDefault && (
              <Button type="button" variant="ghost" onClick={() => setResetting(true)}>
                {t('reset')}
              </Button>
            )}
            <Button type="button" variant="outline" loading={preview.isPending} onClick={() => void showPreview()}>
              {t('preview')}
            </Button>
            {canEdit && (
              <Button type="submit" loading={save.isPending && !resetting}>
                {tc('save')}
              </Button>
            )}
          </div>
          {!canEdit && <p className="text-sm text-muted-foreground">{t('adminsOnly')}</p>}
        </form>
      </Form>

      {shown && (
        <section aria-labelledby="email-preview" className="overflow-hidden rounded-lg border border-border">
          <div className="flex flex-wrap items-baseline gap-x-2 border-b border-border bg-muted px-4 py-2 text-sm">
            <h3 id="email-preview" className="sr-only">
              {t('previewTitle')}
            </h3>
            <span className="text-muted-foreground">{t('subjectLabel')}</span>
            <span className="font-medium">{shown.subject}</span>
            <span className="text-xs text-muted-foreground">{t('previewNote')}</span>
          </div>
          {/* sandbox: the email's HTML runs no script and opens nothing; it brings its own background */}
          <iframe title={t('previewTitle')} sandbox="" srcDoc={shown.html} className="h-[820px] w-full" />
        </section>
      )}

      <AlertDialog open={leavingFor !== null} onOpenChange={(open) => !open && setLeavingFor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('leaveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('confirmLeave')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('stay')}</AlertDialogCancel>
            <AlertDialogAction destructive onClick={() => leavingFor && onChoose(leavingFor)}>
              {t('leave')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={resetting} onOpenChange={(open) => !save.isPending && setResetting(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('resetTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('confirmReset')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={save.isPending}>{tc('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              destructive
              disabled={save.isPending}
              onClick={(event) => {
                event.preventDefault();
                reset();
              }}
            >
              {t('reset')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
