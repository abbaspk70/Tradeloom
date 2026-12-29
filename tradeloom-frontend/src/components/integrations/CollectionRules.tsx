'use client';

import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { CollectionRuleTemplateList } from './CollectionRuleTemplateList';
import { CollectionRuleOverrideList } from './CollectionRuleOverrideList';
import type { IntegrationProvider } from '@/types';

type SubTab = 'templates' | 'overrides';

interface CollectionRulesProps {
  provider?: IntegrationProvider;
}

export function CollectionRules({ provider = 'shopify' }: CollectionRulesProps) {
  const t = useTranslations('integrationStore.rules');
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('templates');
  const tabs = [
    { id: 'templates', label: t('tabTemplates') },
    { id: 'overrides', label: t('tabOverrides') },
  ] as const;

  return (
    <div className="space-y-4">
      {/* Sub-tab navigation */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={activeSubTab === tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeSubTab === tab.id
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Content */}
      {activeSubTab === 'templates' && <CollectionRuleTemplateList provider={provider} />}
      {activeSubTab === 'overrides' && <CollectionRuleOverrideList provider={provider} />}
    </div>
  );
}
