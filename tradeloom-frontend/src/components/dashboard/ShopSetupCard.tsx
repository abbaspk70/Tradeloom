'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'use-intl';
import {
  businessProfileApi,
  entityApi,
  entityTypeApi,
  externalConnectionApi,
  mappingSetApi,
  nodeApi,
  serviceApi,
  serviceTemplateApi,
  syncResourceApi,
  tradeInApi,
} from '@/lib/api';
import type { TenantFeature } from '@/types';
import { SetupChecklist } from './SetupChecklist';
import { shopSetupSteps, type SetupStep, type ShopSetupCounts } from './setup-steps';

const none = Promise.resolve(0);
// Lists read with one row: the page's total is the count
const ONE = { limit: 1 };

/** Only the counts the plan's features need are read; the rest stay 0 and are not shown */
async function readCounts(token: string, features: readonly TenantFeature[]): Promise<ShopSetupCounts> {
  const catalog = features.includes('catalog');
  const store = features.includes('store_sync');
  const tradeIn = features.includes('trade_in');
  const [entityTypes, entities, serviceTypes, services, pages, connections, mappingSets, syncedRecords, tradeInQuestions, tradeInPrices, tradeInRequests] =
    await Promise.all([
      catalog ? entityTypeApi.getAll(token).then((rows) => rows.length) : none,
      catalog ? entityApi.getPage(token, ONE).then((page) => page.meta.total) : none,
      catalog ? serviceTemplateApi.getAll(token).then((rows) => rows.length) : none,
      catalog ? serviceApi.getPage(token, ONE).then((page) => page.meta.total) : none,
      catalog ? nodeApi.getPage(token, ONE).then((page) => page.meta.total) : none,
      store ? externalConnectionApi.getAll(token) : Promise.resolve([]),
      store ? mappingSetApi.getAll(token).then((rows) => rows.length) : none,
      store ? syncResourceApi.getPage(token, { ...ONE, syncStatus: 'synced' }).then((page) => page.meta.total) : none,
      tradeIn ? tradeInApi.getQuestions(token).then((rows) => rows.length) : none,
      tradeIn ? tradeInApi.getPrices(token, ONE).then((page) => page.meta.total) : none,
      tradeIn ? tradeInApi.getRequests(token, ONE).then((page) => page.meta.total) : none,
    ]);
  const active = connections.filter((connection) => connection.isActive);
  return {
    entityTypes,
    entities,
    serviceTypes,
    services,
    pages,
    activeConnections: active.length,
    firstConnectionId: (active[0] ?? connections[0])?.id ?? null,
    mappingSets,
    syncedRecords,
    tradeInQuestions,
    tradeInPrices,
    tradeInRequests,
  };
}

/**
 * The dashboard's checklist for the catalog, the store connection and trade-in
 * (docs/design/onboarding.md OB2), next to the chat's. Shown to admins until every step is done.
 */
export function ShopSetupCard({ getToken, features }: { getToken: () => string | null; features: readonly TenantFeature[] }) {
  const t = useTranslations('setupCards');
  const [steps, setSteps] = useState<SetupStep[] | null>(null);
  const featureKey = features.join(',');

  useEffect(() => {
    const token = getToken();
    const shopFeatures = featureKey.split(',') as TenantFeature[];
    if (!token) return;
    let cancelled = false;
    Promise.all([businessProfileApi.get(token), readCounts(token, shopFeatures)])
      .then(([profile, counts]) => {
        if (!cancelled) setSteps(shopSetupSteps({ features: shopFeatures, profile, counts }));
      })
      .catch((err: unknown) => console.error('Failed to read the shop setup:', err));
    return () => {
      cancelled = true;
    };
  }, [getToken, featureKey]);

  if (!steps || steps.length === 0 || steps.every((step) => step.done)) return null;
  const done = steps.filter((step) => step.done).length;
  return (
    <SetupChecklist
      title={t('shopTitle')}
      description={t('shopText', { done, total: steps.length })}
      steps={steps}
    />
  );
}
