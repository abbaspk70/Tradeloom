'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { EmailConfirmBanner } from '@/components/auth/EmailConfirmBanner';
import { ShopSetupCard } from '@/components/dashboard/ShopSetupCard';
import { SetupChecklist } from '@/components/dashboard/SetupChecklist';
import { MENU_ICONS } from '@/components/frame/frame-icons';
import { Page } from '@/components/frame/Page';
import { useMenu, useOfferedPlans, useViewer } from '@/components/frame/use-frame-data';
import { homeState } from '@/components/home/home-state';
import { MonthCard } from '@/components/home/MonthCard';
import { SetupPath } from '@/components/home/SetupPath';
import { UnansweredCard } from '@/components/home/UnansweredCard';
import { usePlanEnded, useChatSetupSteps } from '@/components/home/use-home-data';
import { WaitingLeads } from '@/components/home/WaitingLeads';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { can, isAdmin } from '@/lib/permissions';

/**
 * The dashboard home (docs/design/dashboard-redesign.md → Foundations 6, Directions A): what
 * it shows follows the shop's state (home-state.ts) — the setup path until the chat is on
 * the website, then the customers waiting first.
 */
export default function DashboardPage() {
  const t = useTranslations('home');
  const { user, getToken } = useAuth();
  const viewer = useViewer();
  const chatSteps = useChatSetupSteps(viewer);
  const plan = usePlanEnded(viewer);
  if (!user || !viewer) return null;

  const hasChat = viewer.features.includes('chat');
  // An admin's state waits for the setup and billing reads; Staff have neither
  const loading = hasChat && ((can(viewer, 'chat.manage') && chatSteps.isPending) || plan.isLoading);
  const state = homeState({ hasChat, chatSteps: chatSteps.data ?? null, planEnded: plan.ended });
  // The catalog, the store and trade-in have their own checklist (onboarding.md OB2)
  const shopSetup = isAdmin(viewer) && viewer.features.some((feature) => feature !== 'chat');

  return (
    <Page title={t('title')} description={t('greeting', { name: user.firstName })}>
      <EmailConfirmBanner />
      {loading ? (
        <div className="grid gap-6 lg:grid-cols-3" role="status" aria-label={t('loading')}>
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-40" />
        </div>
      ) : state.kind === 'setting-up' ? (
        <SetupPath steps={chatSteps.data ?? []} current={state.current} done={state.done} total={state.total} />
      ) : state.kind === 'no-chat' ? (
        <NoChatHome />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            <WaitingLeads viewer={viewer} />
            {state.kind === 'running' && can(viewer, 'unanswered.view') && <UnansweredCard viewer={viewer} />}
          </div>
          {state.kind === 'running' && can(viewer, 'chat.manage') && (
            <div className="flex flex-col gap-6">
              <MonthCard viewer={viewer} />
              {state.openSteps.length > 0 && (
                <SetupChecklist title={t('setup.openTitle')} description={t('setup.openText', { count: state.openSteps.length })} steps={state.openSteps} />
              )}
            </div>
          )}
        </div>
      )}
      {shopSetup && <ShopSetupCard getToken={getToken} features={viewer.features} />}
    </Page>
  );
}

/** A plan without the chat: shortcuts to the shop's own screens, from the menu */
function NoChatHome() {
  const t = useTranslations('home');
  const tn = useTranslations('nav');
  const viewer = useViewer();
  const groups = useMenu(viewer, useOfferedPlans(viewer));
  const items = groups.filter((group) => group.id !== 'daily').flatMap((group) => group.items.filter((item) => !item.locked));
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="home-shortcuts">
      <Card>
        <CardHeader>
          <CardTitle id="home-shortcuts">{t('shortcuts')}</CardTitle>
        </CardHeader>
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map((item) => {
            const Icon = MENU_ICONS[item.icon];
            return (
              <li key={item.id}>
                <Link href={item.href} className="flex items-center gap-3 rounded-lg border border-border p-3 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                  <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">{tn(item.label)}</span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
