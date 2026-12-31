'use client';

import { MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { StepMark } from '@/components/dashboard/SetupChecklist';
import type { SetupStep } from '@/components/dashboard/setup-steps';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/cn';

/**
 * Setting up (foundation 6): the way to a chat on the shop's website, the current step open
 * with its button, the done ones ticked; Try it beside it
 */
export function SetupPath({ steps, current, done, total }: { steps: SetupStep[]; current: SetupStep; done: number; total: number }) {
  const t = useTranslations('home.setup');
  const ts = useTranslations('setupSteps');
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section aria-labelledby="home-setup" className="lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle id="home-setup">{t('title')}</CardTitle>
            <CardDescription>{t('progress', { done, total })}</CardDescription>
          </CardHeader>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((done / total) * 100)}%` }} />
          </div>
          <ol className="flex flex-col gap-1">
            {steps.map((step, index) => {
              const isCurrent = step.key === current.key;
              return (
                <li key={step.key} aria-current={isCurrent ? 'step' : undefined} className={cn('flex gap-3 rounded-lg p-3', isCurrent && 'bg-accent')}>
                  <StepMark done={step.done} number={index + 1} current={isCurrent} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    {step.done || isCurrent ? (
                      <span className={cn('text-sm font-medium', step.done && 'text-muted-foreground line-through')}>{ts(`${step.text}.label`)}</span>
                    ) : (
                      <Link href={step.href} className="text-sm font-medium underline-offset-4 hover:underline">
                        {ts(`${step.text}.label`)}
                      </Link>
                    )}
                    {isCurrent && (
                      <>
                        <span className="text-sm text-muted-foreground">{ts(`${step.text}.hint`)}</span>
                        <Button asChild size="sm" className="mt-2 w-fit">
                          <Link href={step.href}>{t('doIt')}</Link>
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </section>
      <section aria-labelledby="home-try">
        <Card className="items-start">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground" aria-hidden="true">
            <MessageCircleQuestion className="size-5" />
          </span>
          <CardHeader>
            <CardTitle id="home-try">{t('tryTitle')}</CardTitle>
            <CardDescription>{t('tryText')}</CardDescription>
          </CardHeader>
          <Button asChild variant="outline">
            <Link href="/chat?tab=try">{t('tryButton')}</Link>
          </Button>
        </Card>
      </section>
    </div>
  );
}
