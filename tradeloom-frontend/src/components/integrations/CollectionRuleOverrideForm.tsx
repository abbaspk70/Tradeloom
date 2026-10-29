'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  CollectionRuleOverrideResponse,
  CreateCollectionRuleOverrideDto,
  UpdateCollectionRuleOverrideDto,
  CollectionRuleOverrideRule,
  syncResourceApi,
  manualSyncApi,
} from '@/lib/api';
import type { IntegrationProvider, SyncResourceListItem } from '@/types';
import { Button, Modal, SearchableSelect } from '@/components/ui';
import type { SearchableSelectOption } from '@/components/ui';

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
  const [syncResources, setSyncResources] = useState<SyncResourceListItem[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<SyncResourceListItem | null>(null);
  const [syncResourceId, setSyncResourceId] = useState('');
  const [matchPolicy, setMatchPolicy] = useState<'all' | 'any' | ''>('');
  const [rules, setRules] = useState<CollectionRuleOverrideRule[]>([{ ...defaultRule }]);
  const [isActive, setIsActive] = useState(true);
  const [syncNow, setSyncNow] = useState(true);
  const [submitPhase, setSubmitPhase] = useState<SubmitPhase>('idle');
  const [isFetchingResources, setIsFetchingResources] = useState(false);

  // Collections are fetched by search (there can be thousands). In edit mode the
  // override's collection is looked up by its handle to show its name.
  useEffect(() => {
    if (!isOpen) return;
    const token = getToken();
    if (!token) return;
    const query = override ? (override.syncResource?.externalHandle ?? '') : search;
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
    }, override ? 0 : 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [getToken, isOpen, provider, search, override]);

  useEffect(() => {
    if (override) {
      setSyncResourceId(override.syncResourceId);
      setMatchPolicy((override.matchPolicy as 'all' | 'any') || '');
      setRules(override.rules);
      setIsActive(override.isActive);
    } else {
      setSyncResourceId('');
      setMatchPolicy('');
      setRules([{ ...defaultRule }]);
      setIsActive(true);
    }
    setSyncNow(true);
    setSubmitPhase('idle');
    setSearch('');
    setSelected(null);
  }, [override, isOpen]);

  const syncResourceOptions = useMemo<SearchableSelectOption[]>(
    () =>
      syncResources.map((sr) => {
        const name = collectionLabel(sr);
        const handle = sr.externalHandle ? `/${sr.externalHandle}` : '';
        const statusSuffix = sr.syncStatus !== 'synced' ? ` · ${sr.syncStatus}` : '';
        return {
          value: sr.id,
          label: name,
          description: `${handle}${statusSuffix}` || sr.resourceType,
        };
      }),
    [syncResources],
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

    try {
      // Step 1 — persist the override
      setSubmitPhase('saving');
      if (override) {
        await onSave({ matchPolicy: matchPolicy || null, rules, isActive });
      } else {
        await onSave({ provider, syncResourceId, matchPolicy: matchPolicy || null, rules, isActive });
      }

      // Step 2 — optionally fire an immediate sync
      if (syncNow) {
        const resource = resolveResource();
        if (resource) {
          setSubmitPhase('syncing');
          await triggerSync(token, resource.resourceType, resource.resourceId);
        }
      }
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
    if (submitPhase === 'saving') return 'Saving…';
    if (submitPhase === 'syncing') return 'Syncing collection…';
    const action = override ? 'Update' : 'Create';
    return syncNow ? `${action} & Sync Now` : `${action} Override`;
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={override ? 'Edit Collection Rule Override' : 'Create Collection Rule Override'}
      size="2xl"
    >
      <div className="text-sm text-gray-500 mb-4">
        Fixed rules for a specific collection. These bypass the rule template entirely.
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Collection picker */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Collection
          </label>
          {override ? (
            <div className="px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-sm text-gray-700">
              {syncResources.find((sr) => sr.id === override.syncResourceId)?.resourceName
                || override.syncResource?.externalHandle
                || syncResourceId}
            </div>
          ) : (
            <>
              <SearchableSelect
                options={syncResourceOptions}
                value={syncResourceId}
                onChange={(id) => {
                  setSyncResourceId(id);
                  setSelected(syncResources.find((sr) => sr.id === id) ?? null);
                }}
                onSearchChange={setSearch}
                selectedLabel={selected ? collectionLabel(selected) : undefined}
                isLoading={isFetchingResources}
                placeholder="Search by name or handle…"
                searchPlaceholder="Type a collection name or handle…"
                required
                emptyMessage="No collection sync resources found. Sync a collection first."
              />
              {!isFetchingResources && !search && syncResources.length === 0 && (
                <p className="mt-1 text-xs text-amber-600">
                  No synced collections found. Run a sync first to populate this list.
                </p>
              )}
            </>
          )}
        </div>

        {/* Match policy */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Match Policy <span className="font-normal text-gray-400">(optional — overrides template default)</span>
          </label>
          <div className="flex gap-3">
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
                  {policy === '' ? 'Use template default' : policy === 'all' ? 'All must match' : 'Any can match'}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Rules */}
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <label className="text-sm font-medium text-gray-700">
              Rules <span className="text-gray-400 font-normal">({rules.length})</span>
            </label>
            <button
              type="button"
              onClick={addRule}
              className="text-sm text-blue-600 hover:text-blue-800 font-medium"
            >
              + Add Rule
            </button>
          </div>

          {rules.map((rule, index) => (
            <div key={index} className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  Rule {index + 1}
                </span>
                {rules.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRule(index)}
                    className="text-xs text-red-500 hover:text-red-700"
                  >
                    Remove
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-gray-500 mb-0.5 block">Column</label>
                  <select
                    value={rule.column}
                    onChange={(e) => updateRule(index, 'column', e.target.value)}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="tag">Tag</option>
                    <option value="title">Title</option>
                    <option value="product_type">Product Type</option>
                    <option value="vendor">Vendor</option>
                    <option value="variant_title">Variant Title</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-gray-500 mb-0.5 block">Relation</label>
                  <select
                    value={rule.relation}
                    onChange={(e) => updateRule(index, 'relation', e.target.value)}
                    className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="equals">Equals</option>
                    <option value="not_equals">Not Equals</option>
                    <option value="starts_with">Starts With</option>
                    <option value="ends_with">Ends With</option>
                    <option value="contains">Contains</option>
                    <option value="not_contains">Not Contains</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-gray-500 mb-0.5 block">Value</label>
                  <input
                    type="text"
                    value={rule.condition}
                    onChange={(e) => updateRule(index, 'condition', e.target.value)}
                    placeholder="e.g., iphone-14"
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
              Active — override will be applied during sync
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
              Sync collection immediately after saving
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
            {submitPhase === 'saving' ? 'Saving override…' : 'Triggering sync for this collection…'}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2 border-t border-gray-100">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting || (!override && !syncResourceId)}>
            {submitLabel()}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
