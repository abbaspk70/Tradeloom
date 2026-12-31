'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'use-intl';
import { cn } from '@/lib/cn';
import { SIGNUP_STEPS, type SignupStep } from './auth-forms';

/** Where the person is in signup: the three steps, the current one marked, the done ones ticked */
export function SignupSteps({ current }: { current: SignupStep }) {
  const t = useTranslations('auth.signup');
  const currentIndex = SIGNUP_STEPS.indexOf(current);
  return (
    <ol aria-label={t('stepsLabel')} className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
      {SIGNUP_STEPS.map((step, index) => {
        const done = index < currentIndex;
        const active = index === currentIndex;
        return (
          <li key={step} aria-current={active ? 'step' : undefined} className="flex items-center gap-2">
            {index > 0 && <span className="h-px w-4 bg-border sm:w-8" aria-hidden="true" />}
            <span
              className={cn(
                'flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
                active ? 'bg-primary text-primary-foreground' : done ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground',
              )}
              aria-hidden="true"
            >
              {done ? <Check className="size-3.5" strokeWidth={3} /> : index + 1}
            </span>
            <span className={cn(active ? 'font-medium text-foreground' : 'text-muted-foreground')}>
              {t(`steps.${step}`)}
              {done && <span className="sr-only"> ({t('stepDone')})</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
