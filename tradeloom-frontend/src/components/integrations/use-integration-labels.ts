'use client';

import { useTranslations } from 'use-intl';

/**
 * Names of record kinds (entity, node, …), sync statuses and store targets (product, metaobject, …) in the
 * reader's language. The API sends its own English label; a key the messages lack keeps it.
 */
export function useIntegrationLabels() {
  const t = useTranslations('integrations');
  const tMappings = useTranslations('integrationMappings');
  return {
    resourceType: (key: string, fallback: string = key) =>
      t.has(`resourceTypes.${key}` as never) ? t(`resourceTypes.${key}` as never) : fallback,
    syncStatus: (key: string) => (t.has(`syncStatus.${key}` as never) ? t(`syncStatus.${key}` as never) : key),
    targetType: (key: string, fallback: string = key) =>
      tMappings.has(`targetTypes.${key}` as never) ? tMappings(`targetTypes.${key}` as never) : fallback,
  };
}
