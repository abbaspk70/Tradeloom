'use client';

import { Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/cn';
import { activeHref, phoneBarItems, type MenuBadge, type MenuGroup } from '@/lib/menu';
import { MENU_ICONS } from './frame-icons';
import { FrameFoot } from './FrameFoot';
import { FrameMenu } from './FrameMenu';

const tabClasses = (active: boolean) =>
  cn(
    'relative flex h-full flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'text-accent-foreground' : 'text-muted-foreground hover:text-foreground',
  );

/** The phone's bottom bar (foundation 5): the three most used items and Mer, which opens the whole menu */
export function PhoneBar({ groups, counts }: { groups: MenuGroup[]; counts: Record<MenuBadge, number> }) {
  const t = useTranslations('nav');
  const tf = useTranslations('frame');
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const items = phoneBarItems(groups);
  const current = activeHref(groups, pathname);
  const onMore = !items.some((item) => item.href === current);
  return (
    <nav aria-label={tf('menu')} className="fixed inset-x-0 bottom-0 z-40 h-16 border-t border-border bg-card px-2 pb-[env(safe-area-inset-bottom)] font-sans lg:hidden">
      <ul className="grid h-full grid-cols-4 gap-1">
        {items.map((item) => {
          const Icon = MENU_ICONS[item.icon];
          const count = item.badge ? counts[item.badge] : 0;
          return (
            <li key={item.id}>
              <Link href={item.href} aria-current={current === item.href ? 'page' : undefined} className={tabClasses(current === item.href)}>
                <Icon className="size-5" aria-hidden="true" />
                <span className="max-w-full truncate">{t(item.label)}</span>
                {count > 0 && (
                  <span className="absolute top-1.5 left-1/2 ml-2 min-w-4 rounded-full bg-attention px-1 text-center text-xs leading-4 font-semibold text-attention-foreground tabular-nums">
                    <span aria-hidden="true">{count}</span>
                    <span className="sr-only">{t(item.badge === 'newLeads' ? 'newCount' : 'waitingCount', { count })}</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
        <li className="col-start-4">
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" className={cn(tabClasses(onMore && moreOpen), 'h-full w-full')}>
                <Menu className="size-5" aria-hidden="true" />
                {t('more')}
              </Button>
            </SheetTrigger>
            <SheetContent className="gap-6">
              <SheetHeader>
                <SheetTitle>{tf('menu')}</SheetTitle>
                <SheetDescription className="sr-only">{t('main')}</SheetDescription>
              </SheetHeader>
              <FrameMenu groups={groups} counts={counts} onNavigate={() => setMoreOpen(false)} />
              <div className="mt-auto border-t border-border pt-4">
                <FrameFoot onNavigate={() => setMoreOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  );
}
