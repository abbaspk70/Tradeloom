'use client';

import { BRAND_NAME } from '@tradeloom/brand';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'use-intl';
import { switchUiLanguage } from '@/i18n/use-ui-language';
import { useAuth } from '@/contexts/AuthContext';
import { BillingBanner } from '@/components/layout/BillingBanner';
import { SidebarNav } from '@/components/layout/SidebarNav';
import { SidebarLanguage } from '@/components/layout/SidebarLanguage';
import { CompanyFooter } from '@/components/company/CompanyFooter';
import { EmptyState } from '@/components/legacy';
import { useEscapeKey } from '@/components/legacy/use-escape-key';
import { planAllows } from '@/lib/plan-features';

// Icons as simple SVG components


const LogoutIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
  </svg>
);

const MenuIcon = () => (
  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

const CloseIcon = () => (
  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
  </svg>
);

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, isAuthenticated, logout, getToken } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations('frame');
  const locale = useLocale();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  useEscapeKey(sidebarOpen, () => setSidebarOpen(false));

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, router]);

  // The person's own language (Settings → Profile) wins over this browser's: shown at once
  // after sign-in, also on another device
  const chosenLanguage = user?.language;
  useEffect(() => {
    if (chosenLanguage && chosenLanguage !== locale) switchUiLanguage(chosenLanguage);
  }, [chosenLanguage, locale]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-gray-600 bg-opacity-75 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Mobile sidebar: slid out of view when closed, and out of reach (inert) too */}
      <aside
        aria-label={t('menu')}
        inert={!sidebarOpen}
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-gray-900 transform transition-transform duration-300 ease-in-out lg:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between h-16 px-4 bg-gray-800">
          <span className="text-xl font-bold text-white">{BRAND_NAME}</span>
          <button type="button" onClick={() => setSidebarOpen(false)} aria-label={t('closeMenu')} className="text-gray-400 hover:text-white">
            <CloseIcon />
          </button>
        </div>
        <SidebarNav onNavigate={() => setSidebarOpen(false)} />
        <div className="border-t border-gray-800 pb-4">
          <SidebarLanguage />
          <div className="px-4 pt-2">
            <CompanyFooter tone="dark" />
          </div>
        </div>
      </aside>

      {/* Desktop sidebar */}
      <aside aria-label={t('sidebar')} className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex flex-col flex-grow bg-gray-900 overflow-y-auto">
          {/* Logo */}
          <div className="flex items-center h-16 px-4 bg-gray-800">
            <span className="text-xl font-bold text-white">{BRAND_NAME}</span>
          </div>

          {/* Navigation */}
          <SidebarNav />

          {/* User section */}
          <div className="flex-shrink-0 p-4 border-t border-gray-800">
            <div className="flex items-center">
              <div className="flex-shrink-0">
                <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center text-white font-medium">
                  {user?.firstName?.charAt(0)}{user?.lastName?.charAt(0)}
                </div>
              </div>
              <div className="ml-3 flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  {user?.firstName} {user?.lastName}
                </p>
                <p className="text-xs text-gray-400 truncate">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="mt-3 w-full flex items-center px-4 py-2 text-sm font-medium text-gray-300 rounded-lg hover:bg-gray-800 hover:text-white transition-colors"
            >
              <LogoutIcon />
              <span className="ml-3">{t('signOut')}</span>
            </button>
            <SidebarLanguage />
            <div className="px-4 pt-2">
              <CompanyFooter tone="dark" />
            </div>
          </div>
        </div>
      </aside>

      {/* Main content area */}
      <div className="lg:pl-64">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 flex items-center h-16 bg-white border-b border-gray-200 lg:hidden">
          <button
            type="button"
            aria-label={t('openMenu')}
            onClick={() => setSidebarOpen(true)}
            className="px-4 text-gray-500 focus:outline-none"
          >
            <MenuIcon />
          </button>
          <span className="text-lg font-semibold text-gray-900">{BRAND_NAME}</span>
        </header>

        {/* Page content */}
        <main className="py-6 px-4 sm:px-6 lg:px-8">
          {/* A trial's days left, a failed payment or an ended plan (admins: billing is theirs) */}
          {user?.role === 'TENANT_ADMIN' && <BillingBanner getToken={getToken} />}
          {/* A screen of a feature the shop's plan lacks (docs/design/chatbot.md § 1) */}
          {user && !planAllows(user.features, pathname) ? (
            <EmptyState
              title={t('notInPlanTitle')}
              description={t('notInPlanText')}
            />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
