'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { Page } from '@/components/frame/Page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
    case 'look':
      return <ChatLookTab />;
    case 'knowledge':
      return <ChatKnowledgeTab />;
  }
}
