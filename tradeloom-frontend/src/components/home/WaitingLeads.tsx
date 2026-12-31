'use client';

import { CalendarClock, Inbox, Mail, Phone } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { leadContactLinks } from '@/components/chat/chat-lead';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import type { Viewer } from '@/lib/permissions';
import { timeAgo } from './time-ago';
import { useSetLeadStatus } from '@/components/leads/use-leads';
import { HOME_LEADS, useWaitingLeads } from './use-home-data';

/**
 * Väntar på dig (dashboard-redesign.md → Directions, A): the customers who left their details
 * in the chat and wait to be contacted, newest first, each with call, email and "contacted"
 */
export function WaitingLeads({ viewer }: { viewer: Viewer }) {
  const t = useTranslations('home.waiting');
  const localeTag = useLocaleTag();
  const leads = useWaitingLeads(viewer);
  const markContacted = useSetLeadStatus();
  const now = new Date();
  const total = leads.data?.meta.total ?? 0;

  return (
    <section aria-labelledby="home-waiting">
    <Card>
      <CardHeader>
        <CardTitle id="home-waiting" className="flex items-center gap-2">
          {t('title')}
          {total > 0 && <Badge tone="attention">{total}</Badge>}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>

      {leads.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label={t('loading')}>
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : leads.isError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          {t('loadFailed')}
          <Button size="sm" variant="outline" onClick={() => void leads.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : leads.data.data.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg bg-muted px-4 py-8 text-center">
          <Inbox className="size-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium">{t('empty')}</p>
          <p className="text-sm text-muted-foreground">{t('emptyText')}</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {leads.data.data.map((lead) => {
            const links = leadContactLinks(lead);
            const phone = links.find((link) => link.href.startsWith('tel:'));
            const email = links.find((link) => link.href.startsWith('mailto:'));
            return (
              <li key={lead.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-medium">{lead.name}</span>
                    <span className="text-xs text-muted-foreground">{timeAgo(lead.createdAt, now, localeTag)}</span>
                  </div>
                  <p className="line-clamp-2 text-sm text-muted-foreground">{lead.question}</p>
                  {lead.preferredTime && (
                    <Badge tone="booking" className="w-fit">
                      <CalendarClock aria-hidden="true" />
                      {t('wantsBooking', { time: lead.preferredTime })}
                    </Badge>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  {phone && (
                    <Button asChild size="sm" variant="outline">
                      <a href={phone.href} aria-label={t('callName', { name: lead.name })}>
                        <Phone aria-hidden="true" />
                        {t('call')}
                      </a>
                    </Button>
                  )}
                  {email && (
                    <Button asChild size="sm" variant="outline">
                      <a href={email.href} aria-label={t('emailName', { name: lead.name })}>
                        <Mail aria-hidden="true" />
                        {t('email')}
                      </a>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={markContacted.isPending && markContacted.variables?.id === lead.id}
                    disabled={markContacted.isPending}
                    onClick={() => markContacted.mutate({ id: lead.id, status: 'contacted' })}
                    aria-label={t('markContactedName', { name: lead.name })}
                  >
                    {t('markContacted')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {!leads.isPending && !leads.isError && (
        <Link href="/chat/leads" className="text-sm font-medium text-accent-foreground underline-offset-4 hover:underline">
          {total > HOME_LEADS ? t('allWaiting', { count: total }) : t('allLeads')}
        </Link>
      )}
    </Card>
    </section>
  );
}
