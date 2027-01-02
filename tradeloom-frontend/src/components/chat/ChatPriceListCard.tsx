'use client';

import { Link2, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { isApiErrorCode } from '@tradeloom/contracts';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import type { ChatPriceList, ChatPriceListProblem } from '@/types';
import { useCsvProblemText } from './ChatSimpleServicesImportDialog';
import { useChangePriceList, useChatPriceList } from './use-chat';

const STATUS_TONES: Record<ChatPriceList['status'], BadgeTone> = { waiting: 'neutral', read: 'success', failed: 'destructive', held: 'attention' };
// The file's problems shown; the rest are counted
const SHOWN_PROBLEMS = 5;

/**
 * The price list from a link (docs/design/chatbot.md L6): the address of a CSV file in Import
 * CSV's columns, read every night as the list of the chat's services. Shown with the last
 * read's result; a held read (it would remove most of the services) is applied only here.
 */
export function ChatPriceListCard() {
  const t = useTranslations('chat.priceList');
  const list = useChatPriceList();
  const [editing, setEditing] = useState(false);

  return (
    <Card id="chat-price-list" className="scroll-mt-20">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      {list.isError && list.data === undefined ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void list.refetch()} />
      ) : list.data === undefined ? (
        <Skeleton className="h-16" aria-hidden="true" />
      ) : list.data === null || editing ? (
        <AddressForm current={list.data?.url ?? ''} onDone={() => setEditing(false)} onCancel={list.data ? () => setEditing(false) : undefined} />
      ) : (
        <ListState list={list.data} onEdit={() => setEditing(true)} />
      )}
    </Card>
  );
}

function AddressForm({ current, onDone, onCancel }: { current: string; onDone: () => void; onCancel?: () => void }) {
  const t = useTranslations('chat.priceList');
  const tc = useTranslations('common');
  const form = useForm({ defaultValues: { url: current } });
  const change = useChangePriceList();
  const [error, setError] = useState('');
  const typed = useWatch({ control: form.control, name: 'url' });
  const submit = form.handleSubmit(({ url }) => {
    setError('');
    change.mutate(
      { action: 'save', url: url.trim() },
      {
        onSuccess: () => {
          toast.success(t('saved'));
          onDone();
        },
        onError: (err) => setError(err instanceof Error ? err.message : t('saveFailed')),
      },
    );
  });
  return (
    <Form {...form}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <FormField
          control={form.control}
          name="url"
          render={({ field }) => (
            <FormItem label={t('address')} description={t('addressHint')}>
              <Input type="url" spellCheck={false} maxLength={500} placeholder="https://docs.google.com/spreadsheets/d/e/…/pub?output=csv" {...field} />
            </FormItem>
          )}
        />
        <p className="text-sm text-muted-foreground">{t('replaces')}</p>
        <FormError>{error}</FormError>
        <div className="flex gap-2">
          <Button type="submit" size="sm" loading={change.isPending} disabled={!typed.trim()}>
            {t('saveAndRead')}
          </Button>
          {onCancel && (
            <Button type="button" size="sm" variant="outline" onClick={onCancel}>
              {tc('cancel')}
            </Button>
          )}
        </div>
      </form>
    </Form>
  );
}

function ListState({ list, onEdit }: { list: ChatPriceList; onEdit: () => void }) {
  const t = useTranslations('chat.priceList');
  const locale = useLocaleTag();
  const change = useChangePriceList();
  const when = (iso: string) => new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const failed = (fallback: string) => (err: unknown) => toast.error(err instanceof Error ? err.message : fallback);
  const read = (applyRemovals: boolean) => change.mutate({ action: 'read', applyRemovals }, { onError: failed(t('readFailed')) });
  const stop = () =>
    change.mutate(
      { action: 'save', url: null },
      { onSuccess: () => toast.success(t('stopped')), onError: failed(t('saveFailed')) },
    );
  const waiting = list.status === 'waiting';

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link2 aria-hidden="true" className="size-4 text-muted-foreground" />
        <a href={list.url} target="_blank" rel="noopener noreferrer" className="break-all text-accent-foreground underline-offset-4 hover:underline">
          {list.url}
        </a>
        <Badge tone={STATUS_TONES[list.status]}>{t(`status.${list.status}`)}</Badge>
      </div>

      <div role="status" className="flex flex-col gap-1">
        {waiting && <p className="text-muted-foreground">{t('reading')}</p>}
        {list.readAt && list.status !== 'waiting' && <p className="text-muted-foreground">{t('lastRead', { when: when(list.readAt) })}</p>}
        {list.appliedAt && (
          <p>
            {t('applied', {
              when: when(list.appliedAt),
              created: list.created,
              updated: list.updated,
              removed: list.removed,
              unchanged: list.unchanged,
            })}
          </p>
        )}
      </div>

      {list.problem && !waiting && <Problem problem={list.problem} held={list.status === 'held'} />}

      <p className="text-muted-foreground">{t('nightly')}</p>
      <div className="flex flex-wrap gap-2">
        {list.status === 'held' && (
          <Button size="sm" variant="destructive" loading={change.isPending} onClick={() => read(true)}>
            {t('applyRemovals')}
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={waiting || change.isPending} onClick={() => read(false)}>
          <RefreshCw aria-hidden="true" />
          {t('readNow')}
        </Button>
        <Button size="sm" variant="outline" onClick={onEdit}>
          {t('changeAddress')}
        </Button>
        <Button size="sm" variant="outline" disabled={change.isPending} onClick={stop}>
          {t('stop')}
        </Button>
      </div>
    </div>
  );
}

function Problem({ problem, held }: { problem: ChatPriceListProblem; held: boolean }) {
  const t = useTranslations('chat.priceList');
  const te = useTranslations('apiErrors');
  const problemText = useCsvProblemText();
  let lines: string[];
  switch (problem.kind) {
    case 'read':
      lines = [t('problems.read', { message: problem.message })];
      break;
    case 'file':
      lines = [
        t('problems.file', { count: problem.count }),
        ...problem.problems.slice(0, SHOWN_PROBLEMS).map(problemText),
        ...(problem.count > SHOWN_PROBLEMS ? [t('problems.more', { count: problem.count - SHOWN_PROBLEMS })] : []),
      ];
      break;
    case 'import':
      lines = [isApiErrorCode(problem.code) ? te(problem.code, problem.values) : problem.message];
      break;
    case 'wouldRemove':
      lines = [t('problems.wouldRemove', { removing: problem.removing, existing: problem.existing })];
      break;
  }
  return (
    <div className={held ? 'rounded-lg bg-attention px-4 py-3 text-attention-foreground' : 'rounded-lg bg-destructive-soft px-4 py-3 text-destructive'}>
      <p className="font-medium">{held ? t('heldTitle') : t('failedTitle')}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}
