'use client';

import { MAX_ACTIVE_CHAT_KEYS } from '@tradeloom/contracts';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useLocaleTag } from '@/i18n/use-locale-tag';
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
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { API_URL } from '@/lib/api';
import { chatSnippet } from '@/lib/chat-snippet';
import type { ChatKey } from '@/types';
import { useChangeChatKey, useChatKeys } from './use-chat';

/**
 * The line to paste into the shop's website and the chat keys behind it (docs/design/chatbot.md
 * § 5). A key is public, it is in every page; a new one replaces an old one by pasting the new
 * line, then revoking the old key.
 */
export function ChatWebsiteTab() {
  const t = useTranslations('chat');
  const keys = useChatKeys();
  const change = useChangeChatKey();

  if (keys.isError && !keys.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
        {t('website.loadFailed')}
        <Button size="sm" variant="outline" onClick={() => void keys.refetch()}>
          {t('tryAgain')}
        </Button>
      </div>
    );
  }
  if (!keys.data) {
    return (
      <div className="flex flex-col gap-4" aria-hidden="true">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const working = keys.data.filter((key) => !key.revokedAt);
  const newest = working[0];
  const makeKey = () =>
    change.mutate(null, {
      onSuccess: () => toast.success(t('website.keyMade')),
      onError: (error) => toast.error(error instanceof Error ? error.message : t('website.createFailed')),
    });

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('website.addTitle')}</CardTitle>
          <CardDescription>{t('website.addDescription', { tag: '</body>' })}</CardDescription>
        </CardHeader>
        {newest ? (
          <Snippet keyValue={newest.key} />
        ) : (
          <EmptyState
            icon={KeyRound}
            title={t('website.keyFirst')}
            action={
              <Button onClick={makeKey} loading={change.isPending}>
                {t('website.makeKey')}
              </Button>
            }
          />
        )}
      </Card>

      {keys.data.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('website.keysTitle')}</CardTitle>
            {working.length > 0 && working.length < MAX_ACTIVE_CHAT_KEYS && (
              <Button variant="outline" onClick={makeKey} loading={change.isPending}>
                <Plus aria-hidden="true" />
                {t('website.newKey')}
              </Button>
            )}
            <CardDescription>{t('website.keysDescription', { max: MAX_ACTIVE_CHAT_KEYS })}</CardDescription>
          </CardHeader>
          <KeyTable keys={keys.data} newestId={newest?.id} />
        </Card>
      )}
    </div>
  );
}

function Snippet({ keyValue }: { keyValue: string }) {
  const t = useTranslations('chat.website');
  const snippet = chatSnippet(window.location.origin, API_URL, keyValue);
  const copy = () =>
    navigator.clipboard
      .writeText(snippet)
      .then(() => toast.success(t('copied')))
      .catch(() => toast.error(t('copyFailed')));
  return (
    <div className="flex flex-col gap-3">
      <pre aria-label={t('line')} className="rounded-lg border border-border bg-muted p-4 font-mono text-xs break-all whitespace-pre-wrap text-foreground">
        {snippet}
      </pre>
      <Button variant="outline" className="w-fit" onClick={copy}>
        <Copy aria-hidden="true" />
        {t('copy')}
      </Button>
    </div>
  );
}

function KeyTable({ keys, newestId }: { keys: ChatKey[]; newestId: string | undefined }) {
  const t = useTranslations('chat.website');
  const locale = useLocaleTag();
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale);
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t('key')}</TableHead>
          <TableHead>{t('made')}</TableHead>
          <TableHead>{t('state')}</TableHead>
          <TableHead>
            <span className="sr-only">{t('actions')}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((key) => (
          <TableRow key={key.id}>
            <TableCell className="font-mono text-xs break-all">{key.key}</TableCell>
            <TableCell className="whitespace-nowrap">{date(key.createdAt)}</TableCell>
            <TableCell>
              {key.revokedAt ? (
                <Badge tone="neutral">{t('revokedAt', { date: date(key.revokedAt) })}</Badge>
              ) : (
                <Badge tone="success">{key.id === newestId ? t('workingInLine') : t('working')}</Badge>
              )}
            </TableCell>
            <TableCell className="text-right">{!key.revokedAt && <RevokeKey id={key.id} />}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function RevokeKey({ id }: { id: string }) {
  const t = useTranslations('chat.website');
  const change = useChangeChatKey();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" className="text-destructive">
          {t('revoke')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('confirmRevokeTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('confirmRevoke')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={change.isPending}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            destructive
            disabled={change.isPending}
            onClick={(event) => {
              // Closes when the key is revoked, not on the click
              event.preventDefault();
              change.mutate(id, {
                onSuccess: () => {
                  setOpen(false);
                  toast.success(t('revoked'));
                },
                onError: (error) => toast.error(error instanceof Error ? error.message : t('revokeFailed')),
              });
            }}
          >
            {t('revoke')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
