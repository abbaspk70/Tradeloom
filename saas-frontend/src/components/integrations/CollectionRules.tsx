'use client';

import { useState } from 'react';
import { CollectionRuleTemplateList } from './CollectionRuleTemplateList';
import { CollectionRuleOverrideList } from './CollectionRuleOverrideList';
import type { IntegrationProvider } from '@/types';

type SubTab = 'templates' | 'overrides';

interface CollectionRulesProps {
  provider?: IntegrationProvider;
}

export function CollectionRules({ provider = 'shopify' }: CollectionRulesProps) {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('templates');

  return (
    <div className="space-y-4">
      {/* Sub-tab navigation */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          <button
            onClick={() => setActiveSubTab('templates')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              activeSubTab === 'templates'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Rule Templates
          </button>
          <button
            onClick={() => setActiveSubTab('overrides')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              activeSubTab === 'overrides'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Rule Overrides
          </button>
        </nav>
      </div>

      {/* Content */}
      {activeSubTab === 'templates' && <CollectionRuleTemplateList provider={provider} />}
      {activeSubTab === 'overrides' && <CollectionRuleOverrideList provider={provider} />}
    </div>
  );
}

