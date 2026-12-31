'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { WEEKDAYS } from '@tradeloom/contracts';
import { ChevronDown, ChevronUp, MapPin, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm, useFormState, useWatch, type Control } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadFailed } from '@/components/ui/load-failed';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import type { OpeningHours, ShopLocation, Weekday } from '@/types';
import { hoursSummary, locationFormSchema, toLocationForm, toLocationRequest, type LocationForm } from './location-form';
import { useDeleteLocation, useLocations, useReorderLocations, useSaveLocation } from './use-shop-settings';

/** The location being edited: a new one or one of the list */
type Editing = { location: ShopLocation | null };

/**
 * Settings → Locations: where customers find the shop, in the order the chat and the store list
 * them. Admins add, change, move and remove; Staff read.
 */
export function LocationsTab({ canEdit }: { canEdit: boolean }) {
  const t = useTranslations('settings.locations');
  const locations = useLocations();
  const reorder = useReorderLocations();
  const [editing, setEditing] = useState<Editing | null>(null);
  const list = locations.data;

  const move = (index: number, offset: number) => {
    if (!list) return;
    const ids = list.map((location) => location.id);
    [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
    reorder.mutate(ids, { onError: (error) => toast.error(error instanceof Error ? error.message : t('reorderFailed')) });
  };

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        {canEdit && list && list.length > 0 && (
          <Button size="sm" onClick={() => setEditing({ location: null })}>
            <Plus aria-hidden="true" />
            {t('add')}
          </Button>
        )}
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>

      {locations.isError && !list ? (
        <LoadFailed message={t('loadFailed')} onRetry={() => void locations.refetch()} />
      ) : !list ? (
        <Skeleton className="h-32" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title={t('none')}
          action={canEdit ? <Button onClick={() => setEditing({ location: null })}>{t('add')}</Button> : undefined}
        >
          {t('noneText')}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.map((location, index) => (
            <LocationRow
              key={location.id}
              location={location}
              canEdit={canEdit}
              first={index === 0}
              last={index === list.length - 1}
              moving={reorder.isPending}
              onMove={(offset) => move(index, offset)}
              onEdit={() => setEditing({ location })}
            />
          ))}
        </ul>
      )}
      {!canEdit && <p className="text-sm text-muted-foreground">{t('adminsOnly')}</p>}

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className="sm:max-w-xl">
          {editing ? (
            <LocationSheet key={editing.location?.id ?? 'new'} location={editing.location} onDone={() => setEditing(null)} />
          ) : (
            <SheetTitle className="sr-only">{t('add')}</SheetTitle>
          )}
        </SheetContent>
      </Sheet>
    </Card>
  );
}

function LocationRow({
  location,
  canEdit,
  first,
  last,
  moving,
  onMove,
  onEdit,
}: {
  location: ShopLocation;
  canEdit: boolean;
  first: boolean;
  last: boolean;
  moving: boolean;
  onMove: (offset: number) => void;
  onEdit: () => void;
}) {
  const t = useTranslations('settings.locations');
  const tw = useTranslations('weekdays');
  const remove = useDeleteLocation();
  const hours = hoursSummary(location.openingHours as OpeningHours, (day) => tw(`short.${day}`));
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
      {canEdit && (
        <div className="hidden flex-col sm:flex">
          <Button size="icon" variant="ghost" className="size-7" aria-label={t('moveUp', { name: location.name })} disabled={first || moving} onClick={() => onMove(-1)}>
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button size="icon" variant="ghost" className="size-7" aria-label={t('moveDown', { name: location.name })} disabled={last || moving} onClick={() => onMove(1)}>
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {location.name}
          {!location.isActive && <Badge tone="neutral">{t('inactive')}</Badge>}
        </p>
        <p className="text-muted-foreground">
          {location.street}
          {location.district ? `, ${location.district}` : ''}, {location.postalCode} {location.city}
        </p>
        <p className="text-muted-foreground">{hours ?? t('noHours')}</p>
      </div>
      {canEdit && (
        <div className="flex shrink-0 flex-wrap gap-2">
          {/* On a phone the order buttons sit with the others */}
          <Button size="icon" variant="outline" className="sm:hidden" aria-label={t('moveUp', { name: location.name })} disabled={first || moving} onClick={() => onMove(-1)}>
            <ChevronUp aria-hidden="true" />
          </Button>
          <Button size="icon" variant="outline" className="sm:hidden" aria-label={t('moveDown', { name: location.name })} disabled={last || moving} onClick={() => onMove(1)}>
            <ChevronDown aria-hidden="true" />
          </Button>
          <Button size="sm" variant="outline" aria-label={t('editNamed', { name: location.name })} onClick={onEdit}>
            {t('edit')}
          </Button>
          <ConfirmRemove
            label={t('delete')}
            ariaLabel={t('removeNamed', { name: location.name })}
            title={t('removeTitle')}
            description={t('confirmDelete', { name: location.name })}
            onConfirm={() => remove.mutateAsync(location.id)}
            done={t('removed', { name: location.name })}
            failed={t('deleteFailed')}
          />
        </div>
      )}
    </li>
  );
}

function LocationSheet({ location, onDone }: { location: ShopLocation | null; onDone: () => void }) {
  const t = useTranslations('settings.locations');
  const tc = useTranslations('common');
  const form = useForm<LocationForm>({ resolver: zodResolver(locationFormSchema), defaultValues: toLocationForm(location) });
  const save = useSaveLocation();
  const [error, setError] = useState('');

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      await save.mutateAsync({ id: location?.id ?? null, data: toLocationRequest(values) });
      toast.success(t('saved'));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  const text = (name: Exclude<keyof LocationForm, 'hours' | 'isActive'>, label: string, props: React.ComponentProps<typeof Input> & { optional?: boolean; description?: string } = {}) => {
    const { optional, description, ...inputProps } = props;
    return (
      <FormField
        control={form.control}
        name={name}
        render={({ field }) => (
          <FormItem label={label} optional={optional} description={description}>
            <Input {...inputProps} {...field} />
          </FormItem>
        )}
      />
    );
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle>{location ? t('editTitle') : t('add')}</SheetTitle>
        <SheetDescription>{t('sheetDescription')}</SheetDescription>
      </SheetHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-6">
          <div className="grid gap-5 sm:grid-cols-2">
            {text('name', t('name'), { maxLength: 200 })}
            {text('slug', t('slug'), { maxLength: 100, optional: true, description: t('slugHint') })}
          </div>

          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold">{t('address')}</legend>
            {text('street', t('street'), { maxLength: 200, autoComplete: 'street-address' })}
            {text('district', t('district'), { maxLength: 100, optional: true })}
            {text('postalCode', t('postalCode'), { maxLength: 20, autoComplete: 'postal-code' })}
            {text('city', t('city'), { maxLength: 100, autoComplete: 'address-level2' })}
            {text('country', t('country'), { maxLength: 2, autoCapitalize: 'characters', description: t('countryHint'), className: 'w-20' })}
            <div className="grid grid-cols-2 gap-3">
              {text('latitude', t('latitude'), { inputMode: 'decimal', optional: true })}
              {text('longitude', t('longitude'), { inputMode: 'decimal', optional: true })}
            </div>
          </fieldset>

          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="mb-3 text-sm font-semibold">{t('contact')}</legend>
            {text('phone', t('phone'), { type: 'tel', maxLength: 50, optional: true, description: t('phoneHint') })}
            {text('email', t('email'), { type: 'email', maxLength: 200, optional: true, description: t('emailHint') })}
          </fieldset>

          <OpeningHoursFields control={form.control} />

          <FormField
            control={form.control}
            name="isActive"
            render={({ field }) => (
              <FormItem layout="inline" label={t('active')} description={t('activeHint')}>
                <Switch checked={field.value} onCheckedChange={field.onChange} onBlur={field.onBlur} />
              </FormItem>
            )}
          />

          <FormError>{error}</FormError>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={onDone}>
              {tc('cancel')}
            </Button>
            <Button type="submit" loading={save.isPending}>
              {tc('save')}
            </Button>
          </SheetFooter>
        </form>
      </Form>
    </>
  );
}

/** One row per day: open or closed, and the first period's times; further periods are kept as they are */
function OpeningHoursFields({ control }: { control: Control<LocationForm> }) {
  const t = useTranslations('settings.locations');
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-3 text-sm font-semibold">{t('openingHours')}</legend>
      {WEEKDAYS.map((day) => (
        <DayRow key={day} day={day} control={control} />
      ))}
    </fieldset>
  );
}

function DayRow({ day, control }: { day: Weekday; control: Control<LocationForm> }) {
  const t = useTranslations('settings.locations');
  const tw = useTranslations('weekdays');
  const row = useWatch({ control, name: `hours.${day}` });
  const { errors } = useFormState({ control, name: `hours.${day}` });
  const error = errors.hours?.[day]?.message;
  const dayName = tw(`long.${day}`);
  const checkboxId = `location-day-${day}`;
  const errorId = `location-day-${day}-error`;
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 py-1 text-sm">
      <FormField
        control={control}
        name={`hours.${day}.open`}
        render={({ field }) => (
          <div className="flex min-h-9 items-center gap-2">
            <Checkbox id={checkboxId} checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
            <Label htmlFor={checkboxId} className="font-normal">
              {dayName}
            </Label>
          </div>
        )}
      />
      {row.open ? (
        <div className="flex items-center gap-2">
          <FormField
            control={control}
            name={`hours.${day}.opens`}
            render={({ field }) => (
              <Input type="time" aria-label={t('opens', { day: dayName })} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className="max-w-36 min-w-0 flex-1" {...field} />
            )}
          />
          <span aria-hidden="true">–</span>
          <FormField
            control={control}
            name={`hours.${day}.closes`}
            render={({ field }) => (
              <Input type="time" aria-label={t('closes', { day: dayName })} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className="max-w-36 min-w-0 flex-1" {...field} />
            )}
          />
        </div>
      ) : (
        <span className="text-muted-foreground">{t('closed')}</span>
      )}
      {row.open && row.more.length > 0 && <p className="col-start-2 text-xs text-muted-foreground">{t('morePeriods', { count: row.more.length })}</p>}
      {error && (
        <p id={errorId} className="col-start-2 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
