'use client';

import { Lock } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/cn';
import { activeHref, activeItemId, type MenuBadge, type MenuGroup, type MenuItem } from '@/lib/menu';
import { MENU_ICONS } from './frame-icons';

interface FrameMenuProps {
  groups: MenuGroup[];
  counts: Record<MenuBadge, number>;
  /** A link was followed (the phone's sheet closes) */
  onNavigate?: () => void;
}

const itemClasses = (active: boolean) =>
  cn(
    'flex min-h-9 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-muted',
  );

function ItemCount({ badge, count }: { badge: MenuBadge; count: number }) {
  const t = useTranslations('nav');
  if (count <= 0) return null;
  return (
    <Badge tone="attention" className="ml-auto tabular-nums">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">{t(badge === 'newLeads' ? 'newCount' : 'waitingCount', { count })}</span>
    </Badge>
  );
}

function LockedItem({ item, onNavigate }: { item: MenuItem; onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const offer = item.locked?.offer;
  const Icon = MENU_ICONS[item.icon];
  return (
    <Link href={item.href} onClick={onNavigate} className={cn(itemClasses(false), 'text-muted-foreground')}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{t(item.label)}</span>
        <span className="text-xs font-normal">{offer?.kind === 'plan' ? t('includedIn', { plan: offer.planName }) : t('contactUs')}</span>
      </span>
      <Lock className="ml-auto size-3.5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** The menu's groups (the sidebar, and the phone's Mer sheet) */
export function FrameMenu({ groups, counts, onNavigate }: FrameMenuProps) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const currentHref = activeHref(groups, pathname);
  const currentItem = activeItemId(groups, pathname);
  return (
    <nav aria-label={t('main')} className="flex flex-col gap-5 font-sans">
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-0.5">
          {group.label && <h2 className="px-3 pb-1 text-xs font-medium text-muted-foreground">{t(group.label)}</h2>}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              if (item.locked) {
                return (
                  <li key={item.id}>
                    <LockedItem item={item} onNavigate={onNavigate} />
                  </li>
                );
              }
              const Icon = MENU_ICONS[item.icon];
              const open = currentItem === item.id;
              return (
                <li key={item.id}>
                  <Link href={item.href} onClick={onNavigate} aria-current={currentHref === item.href ? 'page' : undefined} className={itemClasses(currentHref === item.href)}>
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(item.label)}</span>
                    {item.badge && <ItemCount badge={item.badge} count={counts[item.badge]} />}
                  </Link>
                  {/* A catalog screen's setup pages, until they become its tabs */}
                  {open && item.setup && (
                    <ul className="mt-0.5 flex flex-col gap-0.5">
                      {item.setup.map((page) => (
                        <li key={page.href}>
                          <Link href={page.href} onClick={onNavigate} aria-current={currentHref === page.href ? 'page' : undefined} className={cn(itemClasses(currentHref === page.href), 'pl-10 font-normal')}>
                            {t(page.label)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
