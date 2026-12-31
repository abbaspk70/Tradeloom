'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { ChatLeadResponse, ShopLocation } from '@tradeloom/contracts';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { BOOKING_NOTE_MAX, BOOKING_TIME_MAX, bookingDefaults, bookingFormSchema, toBookingRequest, type BookingForm } from './lead-booking';
import { useBookLead } from './use-leads';

interface LeadBookingFormProps {
  lead: ChatLeadResponse;
  locations: ShopLocation[];
  onDone: () => void;
}

/**
 * Confirm booking (docs/design/chatbot.md step 5c): the time agreed with the visitor in the
 * shop's words and, when there is an address, the visitor's confirmation email with a note.
 * Nothing the visitor wrote goes into the email; its text is the shop's (Settings → Emails).
 */
export function LeadBookingForm({ lead, locations, onDone }: LeadBookingFormProps) {
  const t = useTranslations('leads.booking');
  // Asked only with several locations; its address goes into the email
  const several = locations.length > 1;
  const schema = useMemo(
    () =>
      bookingFormSchema(
        {
          timeMissing: t('timeMissing'),
          timeTooLong: t('timeTooLong', { max: BOOKING_TIME_MAX }),
          locationMissing: t('locationMissing'),
          noteTooLong: t('noteTooLong', { max: BOOKING_NOTE_MAX }),
        },
        several,
      ),
    [several, t],
  );
  const form = useForm<BookingForm>({ resolver: zodResolver(schema), defaultValues: bookingDefaults(lead) });
  const book = useBookLead(lead.id);
  const [error, setError] = useState('');
  const emailVisitor = useWatch({ control: form.control, name: 'emailVisitor' });

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      await book.mutateAsync(toBookingRequest(values, several));
      toast.success(values.emailVisitor ? t('bookedEmailed') : t('booked'));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'));
    }
  });

  return (
    <Form {...form}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-lg border border-border bg-muted p-4">
        <FormField
          control={form.control}
          name="time"
          render={({ field }) => (
            <FormItem label={t('time')} description={t('timeHint')}>
              <Input autoFocus maxLength={BOOKING_TIME_MAX} {...field} />
            </FormItem>
          )}
        />
        {several && (
          <FormField
            control={form.control}
            name="locationId"
            render={({ field }) => (
              <FormItem label={t('location')} description={t('locationHint')}>
                <Select value={field.value || undefined} onValueChange={field.onChange}>
                  <SelectTrigger onBlur={field.onBlur}>
                    <SelectValue placeholder={t('chooseLocation')} />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((location) => (
                      <SelectItem key={location.id} value={location.id}>
                        {location.isActive ? location.name : t('notOnWebsite', { name: location.name })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
        )}
        {lead.email === null ? (
          <p className="text-sm text-muted-foreground">{t('noEmail')}</p>
        ) : (
          <FormField
            control={form.control}
            name="emailVisitor"
            render={({ field }) => (
              <FormItem layout="inline" label={t('emailVisitor')} description={t('emailVisitorHint', { email: lead.email ?? '' })}>
                <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} onBlur={field.onBlur} />
              </FormItem>
            )}
          />
        )}
        {emailVisitor && (
          <FormField
            control={form.control}
            name="note"
            render={({ field }) => (
              <FormItem label={t('note')} description={t('noteHint')} optional>
                <Textarea rows={2} maxLength={BOOKING_NOTE_MAX} {...field} />
              </FormItem>
            )}
          />
        )}
        <FormError>{error}</FormError>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" onClick={onDone} disabled={book.isPending}>
            {t('cancel')}
          </Button>
          <Button type="submit" loading={book.isPending}>
            {emailVisitor ? t('confirmAndEmail') : t('confirm')}
          </Button>
        </div>
      </form>
    </Form>
  );
}
