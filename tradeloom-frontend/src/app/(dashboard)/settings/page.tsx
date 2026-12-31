'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, ApiError } from '@/lib/api';
import type { User } from '@/types';
import type { Messages } from '@/i18n/messages';
import { PageHeader, Card, CardHeader, Button } from '@/components/legacy';
import { BusinessProfileTab } from '@/components/settings/BusinessProfileForm';
import { LocationsTab } from '@/components/settings/LocationsTab';
import { ImageStorageTab } from '@/components/settings/ImageStorageTab';
import { ApiTokensTab } from '@/components/settings/ApiTokensTab';
import { ContentGuidelinesTab } from '@/components/settings/ContentGuidelinesTab';
import { EmailTemplatesTab } from '@/components/settings/EmailTemplatesTab';
import { TeamTab } from '@/components/settings/TeamTab';
import { BillingTab } from '@/components/settings/BillingTab';
import { MyDataCard } from '@/components/settings/MyDataCard';
import { LanguageCard } from '@/components/settings/LanguageCard';

// Icons
const ProfileIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
  </svg>
);

const SecurityIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
  </svg>
);

const BusinessIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
  </svg>
);

const ImageIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);

const BellIcon = () => (
  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
  </svg>
);

interface SettingsTab {
  id: string;
  label: keyof Messages['settings']['tabs'];
  icon: () => React.JSX.Element;
  account?: boolean;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsTabs />
    </Suspense>
  );
}

function SettingsTabs() {
  const t = useTranslations('settings');
  const { user, getToken } = useAuth();
  // ?tab=emails opens a tab (Chat → Settings links there); an unknown one opens Business.
  // Stripe sends the admin back to ?tab=billing (&checkout=done after paying)
  const searchParams = useSearchParams();
  const [chosenTab, setActiveTab] = useState(searchParams.get('tab') ?? 'business');
  const afterCheckout = searchParams.get('checkout') === 'done';
  // &pack=done after buying extra chat messages
  const afterPack = searchParams.get('pack') === 'done';

  // The team, tokens, content guidelines and email texts are managed by admins only (the gateway refuses everyone else)
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  // The shop's settings first, then the signed-in user's own account; names: settings.tabs.<label>
  const tabs: SettingsTab[] = [
    { id: 'business', label: 'business', icon: BusinessIcon },
    { id: 'locations', label: 'locations', icon: BusinessIcon },
    { id: 'emails', label: 'emails', icon: BellIcon },
    { id: 'content-guidelines', label: 'contentGuidelines', icon: BusinessIcon },
    { id: 'images', label: 'images', icon: ImageIcon },
    ...(isAdmin
      ? ([
          { id: 'team', label: 'team', icon: ProfileIcon },
          { id: 'billing', label: 'billing', icon: BusinessIcon },
        ] satisfies SettingsTab[])
      : []),
    { id: 'profile', label: 'profile', icon: ProfileIcon, account: true },
    { id: 'security', label: 'security', icon: SecurityIcon, account: true },
    { id: 'api-tokens', label: isAdmin ? ('apiTokens' as const) : ('connectedApps' as const), icon: SecurityIcon, account: true },
  ];
  const activeTab = tabs.some((tab) => tab.id === chosenTab) ? chosenTab : 'business';

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
      />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Sidebar Navigation */}
        <Card padding="sm" className="lg:col-span-1 h-fit">
          <nav className="space-y-1 p-2">
            {tabs.map((tab, index) => (
              <React.Fragment key={tab.id}>
                {tab.account && !tabs[index - 1]?.account && (
                  <p className="px-3 pt-4 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{t('yourAccount')}</p>
                )}
                <button
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                    activeTab === tab.id
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <tab.icon />
                  {t(`tabs.${tab.label}`)}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </Card>

        {/* Content Panel */}
        <div className="lg:col-span-3">
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <ProfileTab user={user} getToken={getToken} />
              <LanguageCard current={user?.language ?? null} getToken={getToken} />
              <MyDataCard getToken={getToken} />
            </div>
          )}
          {activeTab === 'business' && <BusinessProfileTab getToken={getToken} />}
          {activeTab === 'locations' && <LocationsTab getToken={getToken} />}
          {activeTab === 'images' && <ImageStorageTab getToken={getToken} />}
          {activeTab === 'content-guidelines' && <ContentGuidelinesTab getToken={getToken} canEdit={isAdmin} />}
          {activeTab === 'emails' && <EmailTemplatesTab getToken={getToken} canEdit={isAdmin} />}
          {activeTab === 'security' && <SecurityTab getToken={getToken} />}
          {activeTab === 'api-tokens' && <ApiTokensTab getToken={getToken} mine={!isAdmin} />}
          {activeTab === 'team' && isAdmin && user && <TeamTab getToken={getToken} currentUserId={user.id} />}
          {activeTab === 'billing' && isAdmin && <BillingTab getToken={getToken} afterCheckout={afterCheckout} afterPack={afterPack} />}
        </div>
      </div>
    </div>
  );
}

// Profile Tab Component
function ProfileTab({ user, getToken }: { user: User | null; getToken: () => string | null }) {
  const t = useTranslations('profile');
  const [formData, setFormData] = useState({
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    email: user?.email || '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getToken();
    if (!token) return;

    setIsLoading(true);
    setMessage({ type: '', text: '' });

    try {
      await authApi.updateProfile(token, formData);
      setMessage({ type: 'success', text: t('saved') });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : t('saveFailed') });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader title={t('title')} description={t('text')} />

      {message.text && (
        <div className={`mb-4 px-4 py-3 rounded-lg text-sm ${
          message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'
        }`}>
          {message.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="settings-first-name" className="block text-sm font-medium text-gray-700 mb-1">{t('firstName')}</label>
            <input id="settings-first-name"
              type="text"
              value={formData.firstName}
              onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
              className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>
          <div>
            <label htmlFor="settings-last-name" className="block text-sm font-medium text-gray-700 mb-1">{t('lastName')}</label>
            <input id="settings-last-name"
              type="text"
              value={formData.lastName}
              onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
              className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            />
          </div>
        </div>
        <div>
          <label htmlFor="settings-email" className="block text-sm font-medium text-gray-700 mb-1">{t('email')}</label>
          <input id="settings-email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>
        <div className="pt-4">
          <Button type="submit" isLoading={isLoading}>{t('save')}</Button>
        </div>
      </form>
    </Card>
  );
}

// Security Tab Component
function SecurityTab({ getToken }: { getToken: () => string | null }) {
  const t = useTranslations('settings.security');
  const [formData, setFormData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formData.newPassword !== formData.confirmPassword) {
      setMessage({ type: 'error', text: t('mismatch') });
      return;
    }

    const token = getToken();
    if (!token) return;

    setIsLoading(true);
    setMessage({ type: '', text: '' });

    try {
      await authApi.changePassword(token, formData.currentPassword, formData.newPassword);
      setMessage({ type: 'success', text: t('changed') });
      setFormData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setMessage({ type: 'error', text: err instanceof ApiError ? err.message : t('failed') });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader title={t('title')} description={t('description')} />

      {message.text && (
        <div className={`mb-4 px-4 py-3 rounded-lg text-sm ${
          message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'
        }`}>
          {message.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
        <div>
          <label htmlFor="settings-current-password" className="block text-sm font-medium text-gray-700 mb-1">{t('current')}</label>
          <input id="settings-current-password"
            type="password"
            required
            value={formData.currentPassword}
            onChange={(e) => setFormData({ ...formData, currentPassword: e.target.value })}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>
        <div>
          <label htmlFor="settings-new-password" className="block text-sm font-medium text-gray-700 mb-1">{t('new')}</label>
          <input id="settings-new-password"
            type="password"
            required
            value={formData.newPassword}
            onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>
        <div>
          <label htmlFor="settings-confirm-new-password" className="block text-sm font-medium text-gray-700 mb-1">{t('confirm')}</label>
          <input id="settings-confirm-new-password"
            type="password"
            required
            value={formData.confirmPassword}
            onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
          />
        </div>
        <div className="pt-4">
          <Button type="submit" isLoading={isLoading}>{t('submit')}</Button>
        </div>
      </form>
    </Card>
  );
}
