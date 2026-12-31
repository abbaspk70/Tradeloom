'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi, entityApi } from '@/lib/api';
import { PageHeader, Card, CardHeader } from '@/components/legacy';
import { ChatSetupCard } from '@/components/chat/ChatSetupCard';
import { EmailConfirmBanner } from '@/components/auth/EmailConfirmBanner';
import { ShopSetupCard } from '@/components/dashboard/ShopSetupCard';

export default function DashboardPage() {
  const t = useTranslations('dashboard');
  const tRole = useTranslations('roles');
  const { user, getToken } = useAuth();
  const [stats, setStats] = useState({ totalEntities: 0, rootEntities: 0 });
  const [recentEntities, setRecentEntities] = useState<Array<{ id: string; name: string; slug: string }>>([]);

  // Entities are part of the catalog; a shop without it sees its account only
  const hasCatalog = user?.features.includes('catalog') ?? false;
  // The chat's contact forms nobody has answered yet (docs/design/chatbot.md § 9)
  const hasChat = user?.features.includes('chat') ?? false;
  // The chat's settings are the admins' (the checklist reads them)
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const [newLeads, setNewLeads] = useState<number | null>(null);

  useEffect(() => {
    const token = getToken();
    if (!token || !hasChat) return;
    let cancelled = false;
    chatApi
      .getLeads(token, { status: 'new', limit: 1 })
      .then((page) => {
        if (!cancelled) setNewLeads(page.meta.total);
      })
      .catch((err: unknown) => console.error('Failed to count the new leads:', err));
    return () => {
      cancelled = true;
    };
  }, [getToken, hasChat]);

  useEffect(() => {
    const token = getToken();
    if (!token || !hasCatalog) return;
    // Counts come from the page totals; only five rows are transferred
    Promise.all([
      entityApi.getPage(token, { sort: 'recent', limit: 5 }),
      entityApi.getPage(token, { roots: true, limit: 1 }),
    ])
      .then(([recent, roots]) => {
        setStats({ totalEntities: recent.meta.total, rootEntities: roots.meta.total });
        setRecentEntities(recent.data);
      })
      .catch((err: unknown) => console.error('Failed to fetch stats:', err));
  }, [getToken, hasCatalog]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('welcome', { name: user?.firstName ?? '' })}
      />

      <EmailConfirmBanner />

      {hasChat && isAdmin && <ChatSetupCard getToken={getToken} />}

      {/* The catalog, the store and trade-in (onboarding.md OB2); nothing for a chat-only plan */}
      {isAdmin && user && user.features.some((feature) => feature !== 'chat') && (
        <ShopSetupCard getToken={getToken} features={user.features} />
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {hasCatalog && (
          <>
        <StatCard
          icon={
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          }
          label={t('totalEntities')}
          value={stats.totalEntities}
          color="blue"
        />
        <StatCard
          icon={
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
          }
          label={t('rootEntities')}
          value={stats.rootEntities}
          color="green"
        />
          </>
        )}
        {hasChat && newLeads !== null && (
          <Link href="/chat/leads" className="block rounded-lg hover:ring-2 hover:ring-blue-200">
            <StatCard
              icon={
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
              }
              label={t('newLeads')}
              value={newLeads}
              color="orange"
            />
          </Link>
        )}
        <StatCard
          icon={
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          }
          label={t('account')}
          value={user?.email || ''}
          color="purple"
          isText
        />
        <StatCard
          icon={
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          }
          label={t('role')}
          value={user ? tRole(user.role) : ''}
          color="orange"
          isText
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Quick Actions */}
        <Card>
          <CardHeader title={t('quickActions')} />
          <div className="space-y-3">
            {hasCatalog && (
            <Link
              href="/entities"
              className="flex items-center gap-4 p-4 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-colors"
            >
              <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                <svg className="h-5 w-5 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">{t('createEntity')}</p>
                <p className="text-xs text-gray-500">{t('createEntityHint')}</p>
              </div>
            </Link>
            )}
            <Link
              href="/settings"
              className="flex items-center gap-4 p-4 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-colors"
            >
              <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center">
                <svg className="h-5 w-5 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-medium text-gray-900">{t('settings')}</p>
                <p className="text-xs text-gray-500">{t('settingsHint')}</p>
              </div>
            </Link>
          </div>
        </Card>

        {hasCatalog && (
        <Card>
          <CardHeader
            title={t('recentEntities')}
            actions={
              <Link href="/entities" className="text-sm text-blue-600 hover:text-blue-500">
                {t('viewAll')}
              </Link>
            }
          />
          {recentEntities.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <p className="text-sm">{t('noEntities')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-gray-100">
              {recentEntities.map((entity) => (
                <li key={entity.id} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded bg-gray-100 flex items-center justify-center">
                      <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{entity.name}</p>
                      <p className="text-xs text-gray-500">/{entity.slug}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        )}
      </div>
    </div>
  );
}

// Stat Card Component
function StatCard({
  icon,
  label,
  value,
  color,
  isText = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  color: 'blue' | 'green' | 'purple' | 'orange';
  isText?: boolean;
}) {
  const colorClasses = {
    blue: 'bg-blue-100 text-blue-600',
    green: 'bg-green-100 text-green-600',
    purple: 'bg-purple-100 text-purple-600',
    orange: 'bg-orange-100 text-orange-600',
  };

  return (
    <Card>
      <div className="flex items-center gap-4">
        <div className={`flex-shrink-0 p-3 rounded-lg ${colorClasses[color]}`}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-gray-500 truncate">{label}</p>
          <p className={`${isText ? 'text-sm truncate' : 'text-2xl font-semibold'} text-gray-900`}>
            {value}
          </p>
        </div>
      </div>
    </Card>
  );
}
