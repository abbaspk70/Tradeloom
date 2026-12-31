'use client';

import { MAX_CHAT_WEB_PAGES } from '@tradeloom/contracts';
import { Globe } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import type { ChatWebPage, ChatWebPagesAdded } from '@/types';
import { LoadFailed } from '@/components/ui/load-failed';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { pageAddresses, pageStatus, type PageStatus } from './chat-web-page';
import { useAddSitemap, useAddWebPages, useChangeWebPage, useChatWebPages } from './use-chat';

type Outcome = Pick<ChatWebPagesAdded, 'added' | 'skipped' | 'moreSkipped'>;

// A page's state as a badge: the word with its tone (ui-rules.md → 7)
const STATUS_TONES: Record<PageStatus['key'], BadgeTone> = { waiting: 'accent', failed: 'destructive', failedKept: 'attention', read: 'success', parts: 'success' };

/**
 * Pages of the shop's own website the bot reads (docs/design/chatbot.md § 2): added by
 * address or from the sitemap, read at once and again every week; a page can be unticked.
 * The list reads again every few seconds while a page waits to be read.
 */
export function ChatWebPagesCard() {
  const t = useTranslations('chat.webPages');
  const pages = useChatWebPages();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const full = (pages.data?.length ?? 0) >= MAX_CHAT_WEB_PAGES;

  return (
    <Card id="chat-web-pages" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
        <CardDescription className="text-xs">{t('onlyAllowed', { max: MAX_CHAT_WEB_PAGES })}</CardDescription>
      </CardHeader>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AddAddresses disabled={full} onOutcome={setOutcome} />
        <AddSitemap disabled={full} onOutcome={setOutcome} />
      </div>
      {outcome && <OutcomeNote outcome={outcome} />}

      {pages.isError && !pages.data ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void pages.refetch()} />
      ) : !pages.data ? (
        <Skeleton className="h-24" aria-hidden="true" />
      ) : pages.data.length === 0 ? (
        <EmptyState icon={Globe} title={t('none')} />
      ) : (
        <PageTable pages={pages.data} />
      )}
    </Card>
  );
}

function AddAddresses({ disabled, onOutcome }: { disabled: boolean; onOutcome: (outcome: Outcome) => void }) {
  const t = useTranslations('chat.webPages');
  const form = useForm({ defaultValues: { addresses: '' } });
  const add = useAddWebPages();
  const typed = useWatch({ control: form.control, name: 'addresses' });
  const submit = form.handleSubmit(({ addresses }) => {
    const { urls, invalid } = pageAddresses(addresses);
    const notHttps = invalid.map((url) => ({ url, reason: t('notHttps') }));
    if (urls.length === 0) {
      onOutcome({ added: 0, skipped: notHttps, moreSkipped: 0 });
      return;
    }
    add.mutate(urls, {
      onSuccess: (result) => {
        onOutcome({ ...result, skipped: [...notHttps, ...result.skipped] });
        form.reset();
      },
      onError: (error) => toast.error(error instanceof Error ? error.message : t('addFailed')),
    });
  });
  return (
    <Form {...form}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <FormField
          control={form.control}
          name="addresses"
          render={({ field }) => (
            <FormItem label={t('addresses')} description={t('onePerLine')}>
              <Textarea rows={3} spellCheck={false} placeholder={'https://www.example.se/frakt\nhttps://www.example.se/om-oss'} {...field} />
            </FormItem>
          )}
        />
        <Button type="submit" size="sm" variant="outline" className="w-fit" loading={add.isPending} disabled={disabled || !typed.trim()}>
          {add.isPending ? t('adding') : t('add')}
        </Button>
      </form>
    </Form>
  );
}

function AddSitemap({ disabled, onOutcome }: { disabled: boolean; onOutcome: (outcome: Outcome) => void }) {
  const t = useTranslations('chat.webPages');
  const form = useForm({ defaultValues: { sitemap: '' } });
  const add = useAddSitemap();
  const typed = useWatch({ control: form.control, name: 'sitemap' });
  const submit = form.handleSubmit(({ sitemap }) => {
    const { urls } = pageAddresses(sitemap);
    if (urls.length !== 1) {
      onOutcome({ added: 0, skipped: [{ url: sitemap.trim(), reason: t('notHttps') }], moreSkipped: 0 });
      return;
    }
    add.mutate(urls[0], {
      onSuccess: (result) => {
        onOutcome(result);
        form.reset();
      },
      onError: (error) => toast.error(error instanceof Error ? error.message : t('sitemapFailed')),
    });
  });
  return (
    <Form {...form}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-2">
        <FormField
          control={form.control}
          name="sitemap"
          render={({ field }) => (
            <FormItem label={t('sitemap')} description={t('sitemapHint')}>
              <Input type="url" spellCheck={false} placeholder="https://www.example.se/sitemap.xml" {...field} />
            </FormItem>
          )}
        />
        <Button type="submit" size="sm" variant="outline" className="w-fit" loading={add.isPending} disabled={disabled || !typed.trim()}>
          {add.isPending ? t('readingSitemap') : t('addFromSitemap')}
        </Button>
      </form>
    </Form>
  );
}

/** What adding did: how many pages, and each address left out with why */
function OutcomeNote({ outcome }: { outcome: Outcome }) {
  const t = useTranslations('chat.webPages');
  return (
    <div role="status" className="rounded-lg bg-muted px-4 py-3 text-sm">
      <p className="font-medium">{t('added', { count: outcome.added })}</p>
      {outcome.skipped.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-muted-foreground">
          {outcome.skipped.map((item) => (
            <li key={`${item.url}-${item.reason}`}>
              <span className="break-all">{item.url}</span>: {item.code ? t(`skip.${item.code}`, { max: MAX_CHAT_WEB_PAGES }) : item.reason}
            </li>
          ))}
          {outcome.moreSkipped > 0 && <li>{t('moreLeftOut', { count: outcome.moreSkipped })}</li>}
        </ul>
      )}
    </div>
  );
}

function PageTable({ pages }: { pages: ChatWebPage[] }) {
  const t = useTranslations('chat.webPages');
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-12">{t('read')}</TableHead>
          <TableHead>{t('page')}</TableHead>
          <TableHead className="hidden sm:table-cell">{t('state')}</TableHead>
          <TableHead className="hidden sm:table-cell">
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {pages.map((page) => (
          <PageRow key={page.id} page={page} />
        ))}
      </TableBody>
    </Table>
  );
}

function PageRow({ page }: { page: ChatWebPage }) {
  const t = useTranslations('chat.webPages');
  const locale = useLocaleTag();
  const change = useChangeWebPage();
  const name = page.title || page.url;
  const status = pageStatus(page);
  const statusText = () => {
    switch (status.key) {
      case 'waiting':
        return t('status.waiting');
      case 'failed':
      case 'failedKept':
        return t(`status.${status.key}`, { error: status.error ?? t('status.unknownReason') });
      case 'read':
        return t('status.read', { parts: status.parts, date: new Date(status.readAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) });
      case 'parts':
        return t('status.parts', { parts: status.parts });
    }
  };
  const failed = (fallback: string) => (error: unknown) => toast.error(error instanceof Error ? error.message : fallback);
  const state = page.included ? (
    <Badge tone={STATUS_TONES[status.key]} className="whitespace-normal">
      {statusText()}
    </Badge>
  ) : (
    <Badge tone="neutral">{t('notIncluded')}</Badge>
  );
  const actions = (
    <div className="flex gap-2 sm:justify-end">
      <Button
        size="sm"
        variant="outline"
        aria-label={t('readAgainNamed', { name })}
        disabled={change.isPending || page.status === 'waiting' || !page.included}
        onClick={() => change.mutate({ id: page.id, action: 'read' }, { onSuccess: () => toast.success(t('readQueued')), onError: failed(t('readFailed')) })}
      >
        {t('readAgain')}
      </Button>
      <ConfirmRemove
        label={t('remove')}
        ariaLabel={t('removeNamed', { name })}
        title={t('removeTitle')}
        description={t('confirmRemove', { url: page.url })}
        onConfirm={() => change.mutateAsync({ id: page.id, action: 'remove' })}
        done={t('removed')}
        failed={t('removeFailed')}
      />
    </div>
  );

  return (
    <TableRow className={page.included ? undefined : 'text-muted-foreground'}>
      <TableCell className="align-top">
        <Checkbox
          aria-label={t('botReads', { url: page.url })}
          checked={page.included}
          disabled={change.isPending}
          onCheckedChange={(checked) => change.mutate({ id: page.id, action: 'include', included: checked === true }, { onError: failed(t('changeFailed')) })}
        />
      </TableCell>
      <TableCell className="align-top">
        {page.title && <p className="font-medium">{page.title}</p>}
        <a href={page.url} target="_blank" rel="noopener noreferrer" className="text-xs break-all text-accent-foreground underline-offset-4 hover:underline">
          {page.url}
        </a>
        <div className="mt-2 flex flex-col gap-2 sm:hidden">
          {state}
          {actions}
        </div>
      </TableCell>
      <TableCell className="hidden align-top sm:table-cell">{state}</TableCell>
      <TableCell className="hidden align-top sm:table-cell">{actions}</TableCell>
    </TableRow>
  );
}
