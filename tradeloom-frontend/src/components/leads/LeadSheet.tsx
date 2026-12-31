'use client';

import type { ChatLeadStatus, ShopLocation } from '@tradeloom/contracts';
import { CalendarCheck, Mail, Phone } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { leadContactLinks, locationName } from '@/components/chat/chat-lead';
import { ConversationMessages, formatChatTime } from '@/components/chat/ConversationMessages';
import { useLeadLabels } from '@/components/chat/use-lead-labels';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { LeadBookingForm } from './LeadBookingForm';
import { LeadStatusBadge } from './LeadStatusBadge';
import { useLead, useSetLeadStatus } from './use-leads';

// The buttons each status offers: forward, and back for a mistake. Booked is set only by
// Confirm booking, which asks for the time
type SettableStatus = Exclude<ChatLeadStatus, 'booked'>;
const NEXT_STATUSES: Record<ChatLeadStatus, SettableStatus[]> = {
  new: ['contacted', 'closed'],
  contacted: ['closed', 'new'],
  booked: ['closed', 'new'],
  closed: ['new'],
};

interface LeadSheetProps {
  /** The open lead (`?lead=`), '' when none */
  id: string;
  locations: ShopLocation[];
  onClose: () => void;
}

/** One lead beside the list (ui-rules.md → 8): who to answer and how, what they asked, the conversation, its status */
export function LeadSheet({ id, locations, onClose }: LeadSheetProps) {
  const t = useTranslations('leads.sheet');
  return (
    <Sheet open={id !== ''} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="sm:max-w-xl">{id ? <LeadDetails key={id} id={id} locations={locations} /> : <SheetTitle className="sr-only">{t('lead')}</SheetTitle>}</SheetContent>
    </Sheet>
  );
}

function LeadDetails({ id, locations }: { id: string; locations: ShopLocation[] }) {
  const t = useTranslations('leads.sheet');
  const tl = useTranslations('leads');
  const labels = useLeadLabels();
  const locale = useLocaleTag();
  const lead = useLead(id);
  const setStatus = useSetLeadStatus();
  const [booking, setBooking] = useState(false);
  const time = (iso: string) => formatChatTime(iso, locale);

  if (lead.isPending) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>{t('lead')}</SheetTitle>
          <SheetDescription>{t('loading')}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3" aria-hidden="true">
          <Skeleton className="h-10" />
          <Skeleton className="h-32" />
          <Skeleton className="h-48" />
        </div>
      </>
    );
  }
  if (lead.isError) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>{t('lead')}</SheetTitle>
          <SheetDescription>{t('loadFailed')}</SheetDescription>
        </SheetHeader>
        <Button variant="outline" className="w-fit" onClick={() => void lead.refetch()}>
          {tl('tryAgain')}
        </Button>
      </>
    );
  }

  const data = lead.data;
  const links = leadContactLinks(data);
  const several = locations.length > 1;
  const changed = data.statusChangedAt
    ? data.statusChangedByName
      ? t('changedAtBy', { time: time(data.statusChangedAt), name: data.statusChangedByName })
      : t('changedAt', { time: time(data.statusChangedAt) })
    : null;

  return (
    <>
      <SheetHeader>
        <SheetTitle>{data.name}</SheetTitle>
        <SheetDescription>{t('sentAt', { time: time(data.createdAt) })}</SheetDescription>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <LeadStatusBadge status={data.status} />
          {changed && <span className="text-xs text-muted-foreground">{changed}</span>}
        </div>
      </SheetHeader>

      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map((link) => {
            const phone = link.href.startsWith('tel:');
            return (
              <Button key={link.href} asChild variant="outline" size="sm">
                <a href={link.href}>
                  {phone ? <Phone aria-hidden="true" /> : <Mail aria-hidden="true" />}
                  {phone ? t('call', { phone: link.label }) : t('email', { email: link.label })}
                </a>
              </Button>
            );
          })}
        </div>
      )}

      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr] sm:gap-y-3">
        <dt className="text-muted-foreground">{t('question')}</dt>
        <dd className="mb-2 whitespace-pre-wrap sm:mb-0">{data.question}</dd>
        {data.preferredTime && (
          <>
            <dt className="text-muted-foreground">{t('timeThatSuits')}</dt>
            <dd className="mb-2 whitespace-pre-wrap sm:mb-0">
              {data.preferredTime}
              {!data.bookedTime && <span className="text-muted-foreground"> ({t('askedNotBooked')})</span>}
            </dd>
          </>
        )}
        {data.bookedTime && (
          <>
            <dt className="text-muted-foreground">{t('bookedTime')}</dt>
            <dd className="mb-2 flex items-start gap-1.5 font-medium sm:mb-0">
              <CalendarCheck className="mt-0.5 size-4 shrink-0 text-booking-foreground" aria-hidden="true" />
              <span className="whitespace-pre-wrap">
                {data.bookedTime}
                {data.bookedAt && <span className="font-normal text-muted-foreground"> ({t('confirmedAt', { time: time(data.bookedAt) })})</span>}
              </span>
            </dd>
          </>
        )}
        {several && (
          <>
            <dt className="text-muted-foreground">{t('location')}</dt>
            <dd className="mb-2 sm:mb-0">{locationName(locations, data.locationId) ?? t('notChosen')}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('reason')}</dt>
        <dd>{labels.reason(data.reason)}</dd>
      </dl>

      <section aria-labelledby="lead-conversation" className="flex flex-col gap-2">
        <h3 id="lead-conversation" className="text-sm font-medium">
          {t('conversation')}
        </h3>
        <ConversationMessages messages={data.messages} empty={t('noMessages')} />
      </section>

      {booking ? (
        <LeadBookingForm lead={data} locations={locations} onDone={() => setBooking(false)} />
      ) : (
        <SheetFooter className="border-t border-border pt-4">
          {data.status !== 'closed' && (
            <Button variant="outline" disabled={setStatus.isPending} onClick={() => setBooking(true)}>
              <CalendarCheck aria-hidden="true" />
              {data.status === 'booked' ? t('changeBooking') : t('confirmBooking')}
            </Button>
          )}
          {NEXT_STATUSES[data.status].map((status, index) => (
            <Button
              key={status}
              variant={index === 0 && status !== 'new' ? 'default' : 'outline'}
              loading={setStatus.isPending && setStatus.variables?.status === status}
              disabled={setStatus.isPending}
              onClick={() => setStatus.mutate({ id: data.id, status })}
            >
              {t(`markAs.${status}`)}
            </Button>
          ))}
        </SheetFooter>
      )}
    </>
  );
}
