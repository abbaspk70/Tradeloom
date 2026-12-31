'use client';

import { useCallback, useState } from 'react';
import { useTranslations } from 'use-intl';
import { Page } from '@/components/frame/Page';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { useListState } from '@/lib/use-list-state';
import { ChatKnowledgeTab } from './ChatKnowledgeTab';
import { ChatLookTab } from './ChatLookTab';
import { ChatSettingsTab } from './ChatSettingsTab';
import { ChatTryTab } from './ChatTryTab';
import { ChatUsageTab } from './ChatUsageTab';
import { ChatWebsiteTab } from './ChatWebsiteTab';

// The tabs in order; labels are the messages chat.tabs.<id>
const TABS = ['settings', 'look', 'website', 'knowledge', 'try', 'usage'] as const;
type TabId = (typeof TABS)[number];

// ?tab=usage opens a tab (the usage email and the home link there); anything else opens Settings
const CHAT_SCREEN = { tab: { default: 'settings', values: TABS } } as const;

/**
 * Chattbot (docs/design/chatbot.md; dashboard-redesign.md step 4e): the shop's chatbot on its own
 * website, its setup pages as tabs. A tab, once opened, stays mounted, so switching tabs keeps a
 * form's unsaved changes.
 */
export function ChatScreen() {
  const t = useTranslations('chat');
  const { state, change } = useListState(CHAT_SCREEN);
  const tab = state.tab as TabId;
  const [opened, setOpened] = useState<ReadonlySet<TabId>>(() => new Set([tab]));
  if (!opened.has(tab)) setOpened(new Set([...opened, tab]));

  return (
    <Page title={t('title')} description={t('description')}>
      <Tabs value={tab} onValueChange={(value) => change({ tab: value }, { replace: true })}>
        <TabsList aria-label={t('title')}>
          {TABS.map((id) => (
            <TabsTrigger key={id} value={id}>
              {t(`tabs.${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map((id) => (
          <TabsContent key={id} value={id} forceMount hidden={id !== tab} className="pt-2">
            {opened.has(id) && <TabPanel id={id} />}
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}

function TabPanel({ id }: { id: TabId }) {
  switch (id) {
    case 'settings':
      return <ChatSettingsTab />;
    case 'website':
      return <ChatWebsiteTab />;
    case 'try':
      return <ChatTryTab />;
    case 'usage':
      return <ChatUsageTab />;
    default:
      return <OldTab id={id} />;
  }
}

/** Look and Knowledge until they move (step 4e, parts 2 and 3): the token and an error line */
function OldTab({ id }: { id: 'look' | 'knowledge' }) {
  const t = useTranslations('common');
  const { getToken } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((message: string) => setError(message), []);
  return (
    <div className="flex flex-col gap-4">
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
          {error}
          <Button size="sm" variant="ghost" onClick={() => setError(null)}>
            {t('dismiss')}
          </Button>
        </div>
      )}
      {id === 'look' ? <ChatLookTab getToken={getToken} onError={onError} /> : <ChatKnowledgeTab getToken={getToken} onError={onError} />}
    </div>
  );
}
