'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { ToggleGroup } from 'radix-ui';
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'use-intl';
import { cn } from '@/lib/cn';
import { THEME_CHOICES, type ThemeChoice } from '@/lib/theme';

const ICONS = { light: Sun, dark: Moon, system: Monitor } satisfies Record<ThemeChoice, unknown>;
const noSubscription = () => () => {};

/** Ljust / Mörkt / Som systemet, saved in the browser (docs/design/dashboard-redesign.md → Decisions 4) */
export function ThemeSwitch({ className }: { className?: string }) {
  const t = useTranslations('ui.theme');
  const { theme, setTheme } = useTheme();
  // The stored choice is known only in the browser: nothing is pressed in the server's HTML
  const inBrowser = useSyncExternalStore(noSubscription, () => true, () => false);
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={t('label')}
      value={inBrowser ? (theme ?? 'system') : ''}
      onValueChange={(value) => value && setTheme(value)}
      className={cn('inline-flex rounded-lg border border-input bg-card p-0.5 font-sans', className)}
    >
      {THEME_CHOICES.map((choice) => {
        const Icon = ICONS[choice];
        return (
          <ToggleGroup.Item
            key={choice}
            value={choice}
            className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
          >
            <Icon className="size-4" aria-hidden="true" />
            {t(choice)}
          </ToggleGroup.Item>
        );
      })}
    </ToggleGroup.Root>
  );
}
