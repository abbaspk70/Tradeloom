'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { CompanyFooter } from '@/components/company/CompanyFooter';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/cn';
import { SETTINGS_ITEM } from '@/lib/menu';
import { MENU_ICONS } from './frame-icons';
import { FrameLanguage } from './FrameLanguage';

/** The menu's foot: Settings, the person and the shop (where a shop switcher would go, foundation 8), language, sign out */
export function FrameFoot({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('frame');
  const tn = useTranslations('nav');
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const onSettings = pathname === SETTINGS_ITEM.href || pathname.startsWith(`${SETTINGS_ITEM.href}/`);
  const SettingsIcon = MENU_ICONS[SETTINGS_ITEM.icon];
  if (!user) return null;
  const initials = `${user.firstName?.charAt(0) ?? ''}${user.lastName?.charAt(0) ?? ''}`;
  return (
    <div className="flex flex-col gap-3 font-sans">
      <Link
        href={SETTINGS_ITEM.href}
        onClick={onNavigate}
        aria-current={onSettings ? 'page' : undefined}
        className={cn(
          'flex min-h-9 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
          onSettings ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-muted',
        )}
      >
        <SettingsIcon className="size-4" aria-hidden="true" />
        {tn(SETTINGS_ITEM.label)}
      </Link>
      <div className="flex items-center gap-3 px-3">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
          {initials}
        </span>
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium">
            {user.firstName} {user.lastName}
          </p>
          {user.tenantName && (
            <p className="truncate text-xs text-muted-foreground">
              <span className="sr-only">{t('shop')}: </span>
              {user.tenantName}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <FrameLanguage />
        <Button variant="ghost" size="sm" onClick={logout}>
          <LogOut aria-hidden="true" />
          {t('signOut')}
        </Button>
      </div>
      <div className="px-3">
        <CompanyFooter tone="theme" />
      </div>
    </div>
  );
}
