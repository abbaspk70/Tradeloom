'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { MAX_CHAT_SIMPLE_SERVICES } from '@tradeloom/contracts';
import { Download, Plus, Tags, Upload } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { businessProfileApi } from '@/lib/api';
import { downloadCSV, generateCSV } from '@/lib/csv';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import type { ChatSimpleService } from '@/types';
import { LoadFailed } from '@/components/ui/load-failed';
import { ChatSimpleServicesImportDialog } from './ChatSimpleServicesImportDialog';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { EMPTY_SIMPLE_SERVICE, byCategory, simplePrice, simpleServiceData, simpleServiceFormSchema, toSimpleServiceForm, type SimpleServiceForm } from './chat-simple-service';
import { simpleServiceCsv } from './simple-service-csv';
import { useDeleteSimpleService, useImportSimpleServices, useSaveSimpleService, useSimpleServices } from './use-chat';

type Editing = { id: string | null; form: SimpleServiceForm };

/**
 * A chat-only shop's own services with prices (docs/design/chatbot.md § 2): what the bot
 * quotes when the shop has no catalog in Tradeloom. Each one reaches the bot as soon as it
 * is saved; Export CSV and Import CSV move the whole list (docs/design/onboarding.md OB3).
 */
export function ChatSimpleServicesCard() {
  const t = useTranslations('chat.simpleServices');
  const services = useSimpleServices();
  const { withToken } = useTenantApi();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [importing, setImporting] = useState(false);
  const importer = useImportSimpleServices();
  const list = services.data;

  // The file the import reads; prices with a decimal comma where the separator is ';' (Swedish Excel)
  const exportCsv = () => {
    if (!list) return;
    withToken(businessProfileApi.csvSeparator)()
      .then((separator) => {
        const { headers, rows } = simpleServiceCsv(list, separator === ';');
        downloadCSV(generateCSV(headers, rows, separator), 'services.csv');
      })
      .catch((err: unknown) => toast.error(err instanceof Error ? err.message : t('exportFailed')));
  };
  const add = () => setEditing({ id: null, form: EMPTY_SIMPLE_SERVICE });

  return (
    <Card id="chat-services" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        {list && (
          <div className="flex flex-wrap gap-2">
            {list.length > 0 && (
              <Button size="sm" variant="outline" onClick={exportCsv}>
                <Download aria-hidden="true" />
                {t('exportCsv')}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
              <Upload aria-hidden="true" />
              {t('importCsv')}
            </Button>
            {list.length > 0 && list.length < MAX_CHAT_SIMPLE_SERVICES && (
              <Button size="sm" variant="outline" onClick={add}>
                <Plus aria-hidden="true" />
                {t('add')}
              </Button>
            )}
          </div>
        )}
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>

      {services.isError && !list ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void services.refetch()} />
      ) : !list ? (
        <Skeleton className="h-24" aria-hidden="true" />
      ) : list.length === 0 ? (
        <EmptyState icon={Tags} title={t('none')} action={<Button onClick={add}>{t('add')}</Button>} />
      ) : (
        <ServiceTable services={list} onEdit={(service) => setEditing({ id: service.id, form: toSimpleServiceForm(service) })} />
      )}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-2xl">
          {editing && <ServiceDialog editing={editing} categories={categoriesOf(list ?? [])} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <ChatSimpleServicesImportDialog open={importing} onOpenChange={setImporting} importer={importer} />
    </Card>
  );
}

const categoriesOf = (services: ChatSimpleService[]) => [...new Set(services.map((service) => service.category).filter((category): category is string => !!category))];

function ServiceTable({ services, onEdit }: { services: ChatSimpleService[]; onEdit: (service: ChatSimpleService) => void }) {
  const t = useTranslations('chat.simpleServices');
  const locale = useLocaleTag();
  const remove = useDeleteSimpleService();
  const grouped = services.some((service) => service.category);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('service')}</TableHead>
          <TableHead className="text-right">{t('price')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('time')}</TableHead>
          <TableHead className="hidden sm:table-cell">
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {byCategory(services).map((group) => (
          <Fragment key={group.category ?? ''}>
            {grouped && (
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead colSpan={4} scope="colgroup" className="h-8 text-foreground">
                  {group.category ?? t('other')}
                </TableHead>
              </TableRow>
            )}
            {group.services.map((service) => {
              const price = simplePrice(service, locale);
              const actions = (
                <div className="flex gap-2 sm:justify-end">
                  <Button size="sm" variant="outline" aria-label={t('editNamed', { name: service.name })} onClick={() => onEdit(service)}>
                    {t('edit')}
                  </Button>
                  <ConfirmRemove
                    label={t('remove')}
                    ariaLabel={t('removeNamed', { name: service.name })}
                    title={t('removeTitle')}
                    description={t('confirmRemove', { name: service.name })}
                    onConfirm={() => remove.mutateAsync(service.id)}
                    done={t('removed')}
                    failed={t('removeFailed')}
                  />
                </div>
              );
              return (
                <TableRow key={service.id}>
                  <TableCell className="align-top">
                    <p className="font-medium">{service.name}</p>
                    {service.description && <p className="mt-0.5 line-clamp-2 text-muted-foreground">{service.description}</p>}
                    {service.link && (
                      <a href={service.link} target="_blank" rel="noopener noreferrer" className="text-xs break-all text-accent-foreground underline-offset-4 hover:underline">
                        {service.link}
                      </a>
                    )}
                    {service.duration && <p className="text-xs text-muted-foreground sm:hidden">{service.duration}</p>}
                    <div className="mt-2 sm:hidden">{actions}</div>
                  </TableCell>
                  <TableCell className="text-right align-top whitespace-nowrap tabular-nums">{t(`priceText.${price.key}`, price.values)}</TableCell>
                  <TableCell className="hidden align-top text-muted-foreground sm:table-cell">{service.duration ?? '—'}</TableCell>
                  <TableCell className="hidden align-top sm:table-cell">{actions}</TableCell>
                </TableRow>
              );
            })}
          </Fragment>
        ))}
      </TableBody>
    </Table>
  );
}

function ServiceDialog({ editing, categories, onDone }: { editing: Editing; categories: string[]; onDone: () => void }) {
  const t = useTranslations('chat.simpleServices');
  const tc = useTranslations('common');
  const schema = useMemo(() => simpleServiceFormSchema((error) => t(`errors.${error}`)), [t]);
  const form = useForm<SimpleServiceForm>({ resolver: zodResolver(schema), defaultValues: editing.form });
  const save = useSaveSimpleService();
  const [error, setError] = useState('');
  // A range already says where the price starts
  const priceTo = useWatch({ control: form.control, name: 'priceTo' });
  const isRange = !!priceTo.trim();

  const submit = form.handleSubmit(async (values) => {
    const checked = simpleServiceData(values);
    if ('error' in checked) return;
    setError('');
    try {
      await save.mutateAsync({ id: editing.id, data: checked.data });
      toast.success(t('saved'));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing.id ? t('editTitle') : t('addTitle')}</DialogTitle>
        <DialogDescription>{t('dialogDescription')}</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem label={t('service')}>
                <Input maxLength={100} placeholder={t('namePlaceholder')} {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem label={t('category')} description={t('categoryHint')} optional>
                <Input maxLength={60} list="chat-service-categories" placeholder={t('categoryPlaceholder')} {...field} />
              </FormItem>
            )}
          />
          <datalist id="chat-service-categories">
            {categories.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <FormField
              control={form.control}
              name="price"
              render={({ field }) => (
                <FormItem label={t('price')} description={t('priceHint')}>
                  <Input inputMode="decimal" placeholder="499" {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="priceTo"
              render={({ field }) => (
                <FormItem label={t('priceTo')} description={t('priceToHint')} optional>
                  <Input inputMode="decimal" placeholder="900" {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="duration"
              render={({ field }) => (
                <FormItem label={t('time')} optional>
                  <Input maxLength={60} placeholder="30–45 min" {...field} />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="priceIsFrom"
            render={({ field }) => (
              <FormItem layout="inline" label={t('priceIsFrom')}>
                <Checkbox checked={field.value && !isRange} disabled={isRange} onCheckedChange={(checked) => field.onChange(checked === true)} onBlur={field.onBlur} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem label={t('about')} optional>
                <Textarea rows={3} maxLength={1000} placeholder={t('aboutPlaceholder')} {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="link"
            render={({ field }) => (
              <FormItem label={t('link')} description={t('linkHint')} optional>
                <Input type="url" maxLength={500} placeholder="https://www.example.se/tjanster/dackbyte" {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="bookingLink"
            render={({ field }) => (
              <FormItem label={t('bookingLink')} description={t('bookingLinkHint')} optional>
                <Input type="url" maxLength={500} placeholder="https://boka.example.se/dackbyte" {...field} />
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onDone}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {tc('save')}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
