import { Check } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import type { SetupStep } from './setup-steps';

/**
 * A dashboard checklist (docs/design/onboarding.md OB2): steps in order, each a link to
 * where it is done; steps with a `group` are shown under its heading. Numbering runs on
 * across groups. The caller hides it once every step is done.
 */
export function SetupChecklist({ title, description, steps }: { title: string; description: string; steps: SetupStep[] }) {
  const t = useTranslations();
  const groups = steps.reduce<{ name: SetupStep['group']; steps: { step: SetupStep; number: number }[] }[]>((list, step, index) => {
    const last = list[list.length - 1];
    if (last && last.name === step.group) last.steps.push({ step, number: index + 1 });
    else list.push({ name: step.group, steps: [{ step, number: index + 1 }] });
    return list;
  }, []);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {groups.map((group) => (
        <div key={group.name ?? 'steps'} className="flex flex-col gap-2">
          {group.name && <h3 className="text-sm font-medium text-muted-foreground">{t(`setupGroups.${group.name}`)}</h3>}
          <ol className="flex flex-col gap-2">
            {group.steps.map(({ step, number }) => (
              <li key={step.key}>
                <Link
                  href={step.href}
                  className={cn(
                    'flex items-start gap-3 rounded-lg border p-3 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    step.done ? 'border-transparent bg-muted' : 'border-border hover:border-input hover:bg-accent',
                  )}
                >
                  <StepMark done={step.done} number={number} />
                  <span className="flex flex-col gap-0.5">
                    <span className={cn('text-sm font-medium', step.done && 'text-muted-foreground line-through')}>{t(`setupSteps.${step.text}.label`)}</span>
                    {!step.done && <span className="text-xs text-muted-foreground">{t(`setupSteps.${step.text}.hint`)}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </Card>
  );
}

/** A step's number, or a tick once done; the word is there for screen readers */
export function StepMark({ done, number, current = false }: { done: boolean; number: number; current?: boolean }) {
  const t = useTranslations('setupCards');
  return (
    <span
      className={cn(
        'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
        done ? 'bg-success text-card' : current ? 'bg-primary text-primary-foreground' : 'border border-input text-muted-foreground',
      )}
    >
      {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : <span aria-hidden="true">{number}</span>}
      <span className="sr-only">{done ? t('done') : t('toDo')}</span>
    </span>
  );
}
