'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { Card, Button } from '@/components/legacy';
import { shopifyApi, nodeGroupApi } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import type { MenuSyncPreview, ShopifyMenu, ShopifyMenuItem } from '@/types';
import { MenuSyncPreviewModal } from './MenuSyncPreview';

interface NodeGroup {
  id: string;
  name: string;
  iconUrl: string | null;
  position: number;
}

function MenuItemTree({ items, depth = 0 }: { items: ShopifyMenuItem[]; depth?: number }) {
  if (items.length === 0) return null;

  return (
    <ul className={depth === 0 ? 'space-y-1' : 'ml-4 mt-1 space-y-1'}>
      {items.map((item) => (
        <li key={item.id}>
          <div className="flex items-center gap-2 py-1 px-2 rounded text-sm hover:bg-gray-50">
            <span className="text-gray-500">
              {item.items && item.items.length > 0 ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
              )}
            </span>
            <span className="font-medium text-gray-900">{item.title}</span>
            <span className="text-xs text-gray-500">{item.type}</span>
          </div>
          {item.items && item.items.length > 0 && (
            <MenuItemTree items={item.items} depth={depth + 1} />
          )}
        </li>
      ))}
    </ul>
  );
}

function countItems(items: ShopifyMenuItem[]): number {
  let count = 0;
  for (const item of items) {
    count++;
    if (item.items) count += countItems(item.items);
  }
  return count;
}

// The menu item title fields, in groups (message keys hold `_` for the dot)
const TITLE_FIELD_GROUPS = [
  { group: 'groupPage', fields: ['name', 'title', 'slug', 'shortDescription', 'seoTitle', 'imageAltText'] },
  { group: 'groupEntity', fields: ['entity.name', 'entity.slug'] },
  { group: 'groupPageType', fields: ['nodeType.label', 'nodeType.key'] },
  { group: 'groupPageGroup', fields: ['nodeGroup.name'] },
  { group: 'groupParent', fields: ['parent.name', 'parent.slug'] },
] as const;

// Uses the tenant's Shopify connection (one per provider per tenant)
// The menu the form opens with; menu-sync defaults to the store's main menu
const DEFAULT_MENU_HANDLE = 'main-menu';

export function MenuSync() {
  const { getToken } = useAuth();
  const t = useTranslations('integrationStore.menu');
  const [nodeGroups, setNodeGroups] = useState<NodeGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  // What the sync would change; the sync runs only from this preview
  const [preview, setPreview] = useState<MenuSyncPreview | null>(null);
  // True for the first load of the default menu
  const [isLoadingMenu, setIsLoadingMenu] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [currentMenu, setCurrentMenu] = useState<ShopifyMenu | null>(null);

  // Form state
  const [menuHandle, setMenuHandle] = useState(DEFAULT_MENU_HANDLE);
  const [menuTitle, setMenuTitle] = useState(() => t('defaultTitle'));
  const [selectedNodeGroupId, setSelectedNodeGroupId] = useState<string>('');
  const [titleField, setTitleField] = useState<string>('name');



  // Sets state only when the answer arrives
  const requestMenu = useCallback(
    (token: string, handle: string) =>
      shopifyApi
        .getMenu(token, handle)
        .then((menu) => {
          setCurrentMenu(menu);
          if (menu) setMenuTitle(menu.title);
        })
        // Menu may not exist yet — that's fine
        .catch(() => setCurrentMenu(null))
        .finally(() => setIsLoadingMenu(false)),
    [],
  );

  const loadCurrentMenu = useCallback(
    async (handle?: string) => {
      const token = getToken();
      if (!token) return;
      const h = (handle ?? menuHandle).trim();
      if (!h) return;
      setIsLoadingMenu(true);
      await requestMenu(token, h);
    },
    [getToken, menuHandle, requestMenu],
  );

  // First load: the node groups and the default menu, state set when they answer
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    nodeGroupApi
      .getAll(token)
      .then(setNodeGroups)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : t('loadGroupsFailed')))
      .finally(() => setIsLoading(false));
    requestMenu(token, DEFAULT_MENU_HANDLE);
  }, [getToken, requestMenu, t]);

  // Clear messages after 5 seconds
  useEffect(() => {
    if (successMessage || error) {
      const timer = setTimeout(() => {
        setSuccessMessage(null);
        setError(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [successMessage, error]);

  const syncBody = () => ({
    menuHandle: menuHandle.trim(),
    menuTitle: menuTitle.trim(),
    nodeGroupId: selectedNodeGroupId || undefined,
    titleField,
  });

  const handlePreview = async () => {
    const token = getToken();
    if (!token) return;

    if (!menuHandle.trim() || !menuTitle.trim()) {
      setError(t('required'));
      return;
    }

    setIsPreviewing(true);
    setError(null);
    setSuccessMessage(null);
    try {
      setPreview(await shopifyApi.previewMenu(token, syncBody()));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('previewFailed'));
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleSync = async () => {
    const token = getToken();
    if (!token) return;

    setIsSyncing(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const result = await shopifyApi.syncMenu(token, syncBody());
      setPreview(null);

      if (result.success) {
        setSuccessMessage(syncedText(result.itemCount, result.skippedCount));
        // Reload menu to show updated items
        await loadCurrentMenu();
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('syncFailed'));
    } finally {
      setIsSyncing(false);
    }
  };

  // Worded from the counts, not the API's English message
  const syncedText = (itemCount: number, skippedCount: number) => {
    if (itemCount === 0) return skippedCount > 0 ? t('noneBuilt') : t('noneMarked');
    const title = menuTitle.trim();
    return skippedCount > 0
      ? t('syncedSkipped', { title, count: itemCount, skipped: skippedCount })
      : t('synced', { title, count: itemCount });
  };

  const handleLoadMenu = () => {
    loadCurrentMenu();
  };

  if (isLoading) {
    return (
      <Card>
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-gray-200 rounded w-1/4"></div>
          <div className="h-10 bg-gray-200 rounded"></div>
          <div className="h-10 bg-gray-200 rounded"></div>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="space-y-6">
          <div>
            <h2 className="text-lg font-medium text-gray-900">{t('title')}</h2>
            <p className="mt-1 text-sm text-gray-500">{t('intro')}</p>
          </div>

          {/* Messages */}
          {successMessage && (
            <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">
              {successMessage}
            </div>
          )}
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          {/* Form */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="menuHandle" className="block text-sm font-medium text-gray-700">
                {t('handle')}
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  id="menuHandle"
                  type="text"
                  value={menuHandle}
                  onChange={(e) => setMenuHandle(e.target.value)}
                  placeholder="main-menu"
                  className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleLoadMenu}
                  disabled={isLoadingMenu || !menuHandle.trim()}
                >
                  {isLoadingMenu ? t('loading') : t('load')}
                </Button>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                {t('handleHint')}
              </p>
            </div>

            <div>
              <label htmlFor="menuTitle" className="block text-sm font-medium text-gray-700">
                {t('menuTitle')}
              </label>
              <input
                id="menuTitle"
                type="text"
                value={menuTitle}
                onChange={(e) => setMenuTitle(e.target.value)}
                placeholder={t('defaultTitle')}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <p className="mt-1 text-xs text-gray-500">
                {t('titleHint')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="nodeGroup" className="block text-sm font-medium text-gray-700">
                {t('group')}
              </label>
              <select
                id="nodeGroup"
                value={selectedNodeGroupId}
                onChange={(e) => setSelectedNodeGroupId(e.target.value)}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">{t('allGroups')}</option>
                {nodeGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500">
                {t('groupHint')}
              </p>
            </div>

            <div>
              <label htmlFor="titleField" className="block text-sm font-medium text-gray-700">
                {t('titleField')}
              </label>
              <select
                id="titleField"
                value={titleField}
                onChange={(e) => setTitleField(e.target.value)}
                className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                {TITLE_FIELD_GROUPS.map(({ group, fields }) => (
                  <optgroup key={group} label={t(group)}>
                    {fields.map((field) => (
                      <option key={field} value={field}>
                        {t(`field.${field.replace('.', '_')}` as never)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p className="mt-1 text-xs text-gray-500">
                {t('titleFieldHint')}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-gray-200">
            <p className="text-sm text-gray-500">{t('explain')}</p>
            <Button
              onClick={handlePreview}
              disabled={isPreviewing || isSyncing || !menuHandle.trim() || !menuTitle.trim()}
            >
              {isPreviewing ? t('comparing') : t('previewAndSync')}
            </Button>
          </div>
        </div>
      </Card>

      <MenuSyncPreviewModal
        preview={preview}
        menuHandle={menuHandle.trim()}
        isSyncing={isSyncing}
        onSync={handleSync}
        onClose={() => setPreview(null)}
      />

      {/* Current Menu Preview */}
      <Card>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-medium text-gray-900">{t('current')}</h2>
              <p className="mt-1 text-sm text-gray-500">
                {currentMenu
                  ? t('currentSummary', { title: currentMenu.title, count: countItems(currentMenu.items) })
                  : t('noMenu')}
              </p>
            </div>
            {currentMenu && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                {currentMenu.id}
              </span>
            )}
          </div>

          {isLoadingMenu ? (
            <div className="animate-pulse space-y-2">
              <div className="h-4 bg-gray-200 rounded w-1/3"></div>
              <div className="h-4 bg-gray-200 rounded w-1/2 ml-4"></div>
              <div className="h-4 bg-gray-200 rounded w-1/4 ml-4"></div>
            </div>
          ) : currentMenu && currentMenu.items.length > 0 ? (
            <div className="border border-gray-200 rounded-lg p-3 bg-gray-50">
              <MenuItemTree items={currentMenu.items} />
            </div>
          ) : currentMenu ? (
            <p className="text-sm text-gray-500 italic">{t('empty')}</p>
          ) : (
            <p className="text-sm text-gray-500 italic">{t('hint')}</p>
          )}
        </div>
      </Card>
    </div>
  );
}
