'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Page } from '@/components/frame/Page';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TabsContent } from '@/components/ui/tabs';
import { useViewer } from '@/components/frame/use-frame-data';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/cn';
import { can, type Action } from '@/lib/permissions';
import { useListState } from '@/lib/use-list-state';
import type { Messages } from '@/i18n/messages';
import { ApiTokensTab } from './ApiTokensTab';
import { BillingTab } from './BillingTab';
import { BusinessProfileTab } from './BusinessProfileForm';
import { ContentGuidelinesTab } from './ContentGuidelinesTab';
import { EmailTemplatesTab } from './EmailTemplatesTab';
import { ImageStorageTab } from './ImageStorageTab';
import { LocationsTab } from './LocationsTab';
import { ProfileTab } from './ProfileTab';
import { SecurityTab } from './SecurityTab';
import { TeamTab } from './TeamTab';

// Every tab; ?tab= in the address opens one (Chat → Settings links to ?tab=emails, Stripe sends
// the admin back to ?tab=billing). Team and Billing are for admins (the gateway refuses everyone else)
const TABS = ['business', 'locations', 'emails', 'content-guidelines', 'images', 'team', 'billing', 'profile', 'security', 'api-tokens'] as const;
type TabId = (typeof TABS)[number];
const TAB_ACTIONS: Partial<Record<TabId, Action>> = { team: 'team.manage', billing: 'billing.manage' };
// The shop's settings first, then the person's own account
const ACCOUNT_TABS: readonly TabId[] = ['profile', 'security', 'api-tokens'];

const SETTINGS_SCREEN = { tab: { default: 'business', values: TABS } } as const;

/** A tab's name: the messages settings.tabs.<label> */
function tabLabel(id: TabId, isAdmin: boolean): keyof Messages['settings']['tabs'] {
  switch (id) {
    case 'content-guidelines':
      return 'contentGuidelines';
    case 'api-tokens':
      // Staff see only their own tokens and Claude connections
      return isAdmin ? 'apiTokens' : 'connectedApps';
    default:
      return id;
  }
}

/**
 * Settings (dashboard-redesign.md step 4f): the shop's settings and the person's own account,
 * the open tab in the address. A computer shows the tabs as a list beside the page in two
 * groups; a phone chooses one from a list above it. A tab, once opened, stays mounted, so
 * switching keeps a form's unsaved changes.
 */
export function SettingsScreen() {
  const t = useTranslations('settings');
  const { getToken } = useAuth();
  const viewer = useViewer();
  const isAdmin = !!viewer && can(viewer, 'settings.edit');
  const { state, change } = useListState(SETTINGS_SCREEN);
  // Stripe's return (&checkout=done, &pack=done) is read once: switching tabs drops it from the address
  const searchParams = useSearchParams();
  const [returned] = useState(() => ({ checkout: searchParams.get('checkout') === 'done', pack: searchParams.get('pack') === 'done' }));

  const tabs = TABS.filter((id) => {
    const action = TAB_ACTIONS[id];
    return !action || (!!viewer && can(viewer, action));
  });
  const tab: TabId = tabs.includes(state.tab as TabId) ? (state.tab as TabId) : 'business';
  const [opened, setOpened] = useState<ReadonlySet<TabId>>(() => new Set([tab]));
  if (!opened.has(tab)) setOpened(new Set([...opened, tab]));

  const shopTabs = tabs.filter((id) => !ACCOUNT_TABS.includes(id));
  const accountTabs = tabs.filter((id) => ACCOUNT_TABS.includes(id));
  const choose = (value: string) => change({ tab: value }, { replace: true });
  const label = (id: TabId) => t(`tabs.${tabLabel(id, isAdmin)}`);

  return (
    <Page title={t('title')} description={t('description')}>
      <TabsPrimitive.Root value={tab} onValueChange={choose} orientation="vertical" className="grid gap-6 font-sans lg:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="lg:hidden">
          <Label htmlFor="settings-section" className="sr-only">
            {t('section')}
          </Label>
          <Select value={tab} onValueChange={choose}>
            <SelectTrigger id="settings-section" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>{t('yourShop')}</SelectLabel>
                {shopTabs.map((id) => (
                  <SelectItem key={id} value={id}>
                    {label(id)}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>{t('yourAccount')}</SelectLabel>
                {accountTabs.map((id) => (
                  <SelectItem key={id} value={id}>
                    {label(id)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <nav aria-label={t('sections')} className="hidden flex-col gap-4 lg:flex">
          <TabGroup title={t('yourShop')} ids={shopTabs} label={label} />
          <TabGroup title={t('yourAccount')} ids={accountTabs} label={label} />
        </nav>

        <div className="min-w-0">
          {tabs.map((id) => (
            <TabsContent key={id} value={id} forceMount hidden={id !== tab}>
              {opened.has(id) && <TabPanel id={id} isAdmin={isAdmin} getToken={getToken} returned={returned} />}
            </TabsContent>
          ))}
        </div>
      </TabsPrimitive.Root>
    </Page>
  );
}

/** One group of tabs in the list beside the page: its name, then its tabs one under another */
function TabGroup({ title, ids, label }: { title: string; ids: TabId[]; label: (id: TabId) => string }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="px-3 text-xs font-medium text-muted-foreground">{title}</p>
      <TabsPrimitive.List aria-label={title} className="flex flex-col gap-0.5">
        {ids.map((id) => (
          <TabsPrimitive.Trigger
            key={id}
            value={id}
            className={cn(
              'rounded-lg px-3 py-2 text-left text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
              'data-[state=active]:bg-accent data-[state=active]:text-accent-foreground',
            )}
          >
            {label(id)}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
    </div>
  );
}

function TabPanel({
  id,
  isAdmin,
  getToken,
  returned,
}: {
  id: TabId;
  isAdmin: boolean;
  getToken: () => string | null;
  returned: { checkout: boolean; pack: boolean };
}) {
  switch (id) {
    case 'profile':
      return <ProfileTab />;
    case 'security':
      return <SecurityTab />;
    case 'team':
      return <TeamTab />;
    case 'billing':
      return <BillingTab afterCheckout={returned.checkout} afterPack={returned.pack} />;
    // Not moved yet (dashboard-redesign.md step 4f, later parts): the token and their own errors
    case 'business':
      return <BusinessProfileTab getToken={getToken} />;
    case 'locations':
      return <LocationsTab getToken={getToken} />;
    case 'emails':
      return <EmailTemplatesTab getToken={getToken} canEdit={isAdmin} />;
    case 'content-guidelines':
      return <ContentGuidelinesTab getToken={getToken} canEdit={isAdmin} />;
    case 'images':
      return <ImageStorageTab getToken={getToken} />;
    case 'api-tokens':
      return <ApiTokensTab getToken={getToken} mine={!isAdmin} />;
  }
}
