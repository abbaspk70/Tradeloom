'use client';

import { DEFAULT_CURRENCY, type OfferedPlan } from '@tradeloom/contracts';
import { useId } from 'react';
import { useLocale, useTranslations } from 'use-intl';
import { FormError } from '@/components/ui/form';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { UI_LOCALE_TAGS } from '@/i18n/language';
import { formatAmount } from '@/lib/plan-prices';
import { planIncludes } from './signup-plan';

/** Signup's first step: the offered plans as cards, prices from the API in the reader's language */
export function SignupPlanStep({
  plans,
  failed,
  value,
  onChange,
  error,
}: {
  plans: OfferedPlan[] | undefined;
  failed: boolean;
  value: string | null;
  onChange: (plan: string) => void;
  error: string;
}) {
  const t = useTranslations('auth.signup');
  const tf = useTranslations('features');
  const localeTag = UI_LOCALE_TAGS[useLocale()];
  const id = useId();
  if (failed) return <FormError>{t('plansFailed')}</FormError>;
  if (!plans) {
    return (
      <div className="grid gap-3 sm:grid-cols-2" role="status" aria-label={t('loadingPlans')}>
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
    );
  }
  const price = (plan: OfferedPlan, interval: 'month' | 'year') => {
    const found = plan.prices.find((p) => p.currency === DEFAULT_CURRENCY && p.interval === interval);
    return found ? formatAmount(found.amount, DEFAULT_CURRENCY, localeTag) : null;
  };
  return (
    <div className="flex flex-col gap-2">
      <RadioGroup
        value={value ?? ''}
        onValueChange={onChange}
        aria-label={t('plan')}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={error ? true : undefined}
        className="sm:grid-cols-2"
      >
        {plans.map((plan) => {
          const monthly = price(plan, 'month');
          const yearly = price(plan, 'year');
          const itemId = `${id}-${plan.key}`;
          return (
            <label
              key={plan.key}
              htmlFor={itemId}
              className="flex cursor-pointer gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-input has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
            >
              <RadioGroupItem value={plan.key} id={itemId} className="mt-1" />
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-base font-semibold">{plan.name}</span>
                {monthly && <span className="text-sm font-medium">{t('perMonth', { price: monthly })}</span>}
                <span className="text-sm text-muted-foreground">{planIncludes(plan, (feature) => tf(feature))}</span>
                {plan.features.includes('chat') && <span className="text-sm text-muted-foreground">{t('chatMessages', { count: plan.monthlyMessages })}</span>}
                {yearly && <span className="text-xs text-muted-foreground">{t('orYearly', { price: yearly })}</span>}
              </span>
            </label>
          );
        })}
      </RadioGroup>
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
