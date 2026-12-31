import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { Card, CardHeader } from '@/components/legacy';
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
      <CardHeader title={title} description={description} />
      {groups.map((group) => (
        <div key={group.name ?? 'steps'} className="mt-4">
          {group.name && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{t(`setupGroups.${group.name}`)}</h3>}
          <ol className="space-y-2">
            {group.steps.map(({ step, number }) => (
              <li key={step.key}>
                <Link
                  href={step.href}
                  className={`flex items-start gap-3 rounded-md border p-3 ${step.done ? 'border-gray-100 bg-gray-50' : 'border-gray-200 hover:border-blue-300 hover:bg-blue-50'}`}
                >
                  <span
                    aria-label={step.done ? t('setupCards.done') : t('setupCards.toDo')}
                    className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-xs ${step.done ? 'bg-green-700 text-white' : 'border border-gray-300 text-gray-500'}`}
                  >
                    {step.done ? '✓' : number}
                  </span>
                  <span>
                    <span className={`block text-sm font-medium ${step.done ? 'text-gray-500 line-through' : 'text-gray-900'}`}>{t(`setupSteps.${step.text}.label`)}</span>
                    {!step.done && <span className="block text-xs text-gray-600">{t(`setupSteps.${step.text}.hint`)}</span>}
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
