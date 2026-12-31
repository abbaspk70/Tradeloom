'use client';

import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { useSyncExternalStore } from 'react';
import { useTranslations } from 'use-intl';
import { cn } from '@/lib/cn';

// Short notices after an action (docs/design/ui-rules.md → 5): the success toast repeats the
// button's verb ("Ändringarna sparades"). Call toast.success(t('…')) anywhere; <Toaster /> in
// the root (ThemeProvider) shows them. Radix Toast: announced to screen readers (errors at
// once), paused on hover and focus, F8 jumps to them, swiped away on a phone. No style is
// injected at runtime, so the CSP needs nothing.

type Tone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  tone: Tone;
  text: string;
}

const NONE: ToastItem[] = [];
let items: ToastItem[] = NONE;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: ToastItem[]) {
  items = next;
  listeners.forEach((listener) => listener());
}

function show(tone: Tone, text: string) {
  publish([...items.slice(-2), { id: nextId++, tone, text }]);
}

function dismiss(id: number) {
  publish(items.filter((item) => item.id !== id));
}

export const toast = {
  success: (text: string) => show('success', text),
  error: (text: string) => show('error', text),
  info: (text: string) => show('info', text),
};

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info } satisfies Record<Tone, unknown>;
const ICON_CLASSES: Record<Tone, string> = { success: 'text-success', error: 'text-destructive', info: 'text-accent-foreground' };

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function Toaster() {
  const t = useTranslations('ui');
  const list = useSyncExternalStore(subscribe, () => items, () => NONE);
  return (
    <ToastPrimitive.Provider swipeDirection="right" duration={5000} label={t('notifications')}>
      {list.map(({ id, tone, text }) => {
        const Icon = ICONS[tone];
        return (
          <ToastPrimitive.Root
            key={id}
            type={tone === 'error' ? 'foreground' : 'background'}
            onOpenChange={(open) => !open && dismiss(id)}
            className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 font-sans text-sm text-card-foreground shadow-lg data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom-2 data-[swipe=end]:translate-x-(--radix-toast-swipe-end-x) data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x)"
          >
            <Icon className={cn('mt-0.5 size-4 shrink-0', ICON_CLASSES[tone])} aria-hidden="true" />
            <ToastPrimitive.Description className="flex-1">{text}</ToastPrimitive.Description>
            <ToastPrimitive.Close className="rounded-md p-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">{t('close')}</span>
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        );
      })}
      <ToastPrimitive.Viewport className="fixed right-0 bottom-0 z-[60] flex w-full max-w-sm flex-col gap-2 p-4 outline-none" />
    </ToastPrimitive.Provider>
  );
}
