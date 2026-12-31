'use client';

import { useState, useEffect, useMemo } from 'react';
import { useTranslations } from 'use-intl';
import { useIntegrationLabels } from './use-integration-labels';
import { RULE_COLUMNS, RULE_RELATIONS, useRuleWords } from './collection-rule-options';
import { useAuth } from '@/contexts/AuthContext';
import {
  ApiError,
  CollectionRuleOverrideResponse,
  CreateCollectionRuleOverrideDto,
  UpdateCollectionRuleOverrideDto,
  CollectionRuleOverrideRule,
  syncResourceApi,
  manualSyncApi,
} from '@/lib/api';
import type { IntegrationProvider, SyncResourceListItem } from '@/types';
import { Button, Modal, SearchableSelect } from '@/components/legacy';
import type { SearchableSelectOption } from '@/components/legacy';

interface CollectionRuleOverrideFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (dto: CreateCollectionRuleOverrideDto | UpdateCollectionRuleOverrideDto) => Promise<void>;
  override: CollectionRuleOverrideResponse | null;
  provider?: IntegrationProvider;
}

const defaultRule: CollectionRuleOverrideRule = {
  column: 'tag',
  relation: 'equals',
  condition: '',
};

type SubmitPhase = 'idle' | 'saving' | 'syncing';

const collectionLabel = (sr: SyncResourceListItem) =>
  sr.resourceName || sr.externalHandle || sr.resourceId;

export function CollectionRuleOverrideForm({
  isOpen,
  onClose,
  onSave,
  override,
  provider = 'shopify',
}: CollectionRuleOverrideFormProps) {
  const { getToken } = useAuth();
  const t = useTranslations('integrationStore.ruleOverrides');
  const tRules = useTranslations('integrationStore.rules');
  const labels = useIntegrationLabels();
  const words = useRuleWords();
  const [syncResources, setSyncResources] = useState<SyncResourceListItem[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SyncResourceListItem | null>(null);
  // The parent remounts the form (key) each time it opens, so state starts from props
  const [syncResourceId, setSyncResourceId] = useState(override?.syncResourceId ?? '');
  const [matchPolicy, setMatchPolicy] = useState<'all' | 'any' | ''>(
    (override?.matchPolicy as 'all' | 'any' | null) || '',
  );
  const [rules, setRules] = useState<CollectionRuleOverrideRule[]>(
    override ? override.rules : [{ ...defaultRule }],
  );
  const [isActive, setIsActive] = useState(override?.isActive ?? true);
  const [syncNow, setSyncNow] = useState(true);
  const [submitPhase, setSubmitPhase] = useState<SubmitPhase>('idle');
  // A failed save or sync; after a saved create only Close is left (saving again would make a second set of rules)
  const [saveError, setSaveError] = useState<{ text: string; savedNew: boolean } | null>(null);
  const [isFetchingResources, setIsFetchingResources] = useState(false);

  // Collections are fetched by search (there can be thousands); editing does not
  // change the collection, so only the create form searches
  useEffect(() => {
    if (!isOpen || override) return;
    const token = getToken();
    if (!token) return;
    const query = search;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsFetchingResources(true);
      try {
        const result = await syncResourceApi.getPage(token, {
          provider,
          targetType: 'collection',
          search: query.trim() || undefined,
          limit: 50,
        });
        if (!cancelled) setSyncResources(result.data);
      } catch (err) {
        if (!cancelled) console.error('Failed to fetch sync resources:', err);
      } finally {
        if (!cancelled) setIsFetchingResources(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [getToken, isOpen, provider, search, override]);


  const syncResourceOptions = useMemo<SearchableSelectOption[]>(
    () =>
      syncResources.map((sr) => {
        const name = collectionLabel(sr);
        const handle = sr.externalHandle ? `/${sr.externalHandle}` : '';
        const statusSuffix = sr.syncStatus !== 'synced' ? ` · ${labels.syncStatus(sr.syncStatus)}` : '';
        return {
          value: sr.id,
          label: name,
          description: `${handle}${statusSuffix}` || labels.resourceType(sr.resourceType),
        };
      }),
    [syncResources, labels],
  );

  // Resolve the local resource (node/entity/service) for the current selection
  const resolveResource = (): { resourceType: string; resourceId: string } | null => {
    // Edit mode — use override's embedded sync resource
    if (override?.syncResource) {
      return {
        resourceType: override.syncResource.resourceType,
        resourceId: override.syncResource.resourceId,
      };
    }
    // Create mode — the picked row
    if (!selected) return null;
    return { resourceType: selected.resourceType, resourceId: selected.resourceId };
  };

  const triggerSync = async (token: string, resourceType: string, resourceId: string) => {
    switch (resourceType) {
      case 'node':    return manualSyncApi.syncNode(token, resourceId);
      case 'entity':  return manualSyncApi.syncEntity(token, resourceId);
      case 'service': return manualSyncApi.syncService(token, resourceId);
      default:        return manualSyncApi.syncNode(token, resourceId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    setSaveError(null);
    let saved = false;
    try {
      // Step 1 — persist the override
      setSubmitPhase('saving');
      if (override) {
        await onSave({ matchPolicy: matchPolicy || null, rules, isActive });
      } else {
        await onSave({ provider, syncResourceId, matchPolicy: matchPolicy || null, rules, isActive });
      }
      saved = true;

      // Step 2 — optionally fire an immediate sync
      if (syncNow) {
        const resource = resolveResource();
        if (resource) {
          setSubmitPhase('syncing');
          await triggerSync(token, resource.resourceType, resource.resourceId);
        }
      }
      onClose();
    } catch (err) {
      const text = err instanceof ApiError ? err.message : tRules('saveFailed');
      setSaveError({ text: saved ? t('savedSyncFailed', { error: text }) : text, savedNew: saved && !override });
    } finally {
      setSubmitPhase('idle');
    }
  };

  const addRule = () => setRules([...rules, { ...defaultRule }]);
  const removeRule = (index: number) => setRules(rules.filter((_, i) => i !== index));
  const updateRule = (index: number, field: keyof CollectionRuleOverrideRule, value: string) => {
    const next = [...rules];
    next[index] = { ...next[index], [field]: value };
    setRules(next);
  };

  const isSubmitting = submitPhase !== 'idle';

  const submitLabel = () => {
    if (submitPhase === 'saving') return tRules('saving');
    if (submitPhase === 'syncing') return t('syncing');
    if (override) return syncNow ? t('saveAndSync') : tRules('save');
    return syncNow ? t('createAndSync') : tRules('create');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={override ? t('formEdit') : t('formCreate')}
      size="2xl"
    >
      <div className="text-sm text-gray-500 mb-4">
        {t('formIntro')}
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Collection picker */}
        <div>
          <label htmlFor="override-collection" className="block text-sm font-medium text-gray-700 mb-1">
            {t('collection')}
          </label>
          {override ? (
            <div className="px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-sm text-gray-700">
              {override.resourceName
                || override.syncResource?.externalHandle
                || syncResourceId}
            </div>
          ) : (
            <>
              <SearchableSelect id="override-collection"
                options={syncResourceOptions}
                value={syncResourceId}
                onChange={(id) => {
                  setSyncResourceId(id);
                  setSelected(syncResources.find((sr) => sr.id === id) ?? null);
                }}
                onSearchChange={setSearch}
                selectedLabel={selected ? collectionLabel(selected) : undefined}
                isLoading={isFetchingResources}
                placeholder={t('searchPlaceholder')}
                searchPlaceholder={t('searchInput')}
                required
                emptyMessage={t('noneFound')}
              />
              {!isFetchingResources && !search && syncResources.length === 0 && (
                <p className="mt-1 text-xs text-amber-600">
                  {t('noneSynced')}
                </p>
              )}
            </>
          )}
        </div>

        {/* Match policy */}
        <div>
          <span id="override-match-policy" className="block text-sm font-medium text-gray-700 mb-1">
            {tRules('match')} <span className="font-normal text-gray-500">{t('policyOptional')}</span>
          </span>
          <div role="group" aria-labelledby="override-match-policy" className="flex gap-3">
            {(['', 'all', 'any'] as const).map((policy) => (
              <label key={policy} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="matchPolicy"
                  value={policy}
                  checked={matchPolicy === policy}
                  onChange={() => setMatchPolicy(policy)}
                  className="accent-blue-600"
                />
                <span className="text-sm text-gray-700">
                  {policy === '' ? t('policyDefault') : words.policy(policy)}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Rules */}
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <p className="text-sm font-medium text-gray-700">
              {tRules('ruleCount', { count: rules.length })}
            </p>
            <button
              type="button"
              onClick={addRule}
              className="text-sm text-blue-600 hover:text-blue-800 font-medium"
            >
              {tRules('addCondition')}
            </button>
          </div>

          {rules.map((rule, index) => (
            <div key={index} className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {tRules('condition', { n: index + 1 })}
                </span>
                {rules.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRule(index)}
                    className="text-xs text-red-500 hover:text-red-700"
                  >
                    {tRules('remove')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor={`override-rule-${index}-column`} className="text-xs text-gray-500 mb-0.5 block">{tRules('storeField')}</label>
                  <select id={`override-rule-${index}-column`}
                    value={rule.column}
                    onChange={(e) => updateRule(index, 'column', e.target.value)}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {RULE_COLUMNS.map((column) => (
                      <option key={column} value={column}>{words.column(column)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={`override-rule-${index}-relation`} className="text-xs text-gray-500 mb-0.5 block">{tRules('comparison')}</label>
                  <select id={`override-rule-${index}-relation`}
                    value={rule.relation}
                    onChange={(e) => updateRule(index, 'relation', e.target.value)}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {RULE_RELATIONS.map((relation) => (
                      <option key={relation} value={relation}>{words.relation(relation)}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={`override-rule-${index}-value`} className="text-xs text-gray-500 mb-0.5 block">{tRules('value')}</label>
                  <input id={`override-rule-${index}-value`}
                    type="text"
                    value={rule.condition}
                    onChange={(e) => updateRule(index, 'condition', e.target.value)}
                    placeholder={t('valuePlaceholder')}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Active + Sync Now */}
        <div className="space-y-2 border border-gray-100 rounded-lg p-3 bg-gray-50">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isActiveOverride"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="rounded accent-blue-600"
            />
            <label htmlFor="isActiveOverride" className="text-sm text-gray-700">
              {t('activeLabel')}
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="syncNow"
              checked={syncNow}
              onChange={(e) => setSyncNow(e.target.checked)}
              className="rounded accent-blue-600"
            />
            <label htmlFor="syncNow" className="text-sm text-gray-700">
              {t('syncNow')}
            </label>
          </div>
        </div>

        {/* Progress indicator */}
        {isSubmitting && (
          <div className="flex items-center gap-2 text-sm text-blue-600">
            <svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            {submitPhase === 'saving' ? t('savingRules') : t('startingSync')}
          </div>
        )}

        {saveError && (
          <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {saveError.text}
          </p>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            {saveError?.savedNew ? tRules('close') : tRules('cancel')}
          </Button>
          <Button type="submit" disabled={isSubmitting || (!override && !syncResourceId) || saveError?.savedNew}>
            {submitLabel()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
