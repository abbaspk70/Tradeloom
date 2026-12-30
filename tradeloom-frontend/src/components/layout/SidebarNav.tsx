'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';
import type { Messages } from '@/i18n/messages';
import { useAuth } from '@/contexts/AuthContext';
import { chatApi, chatDraftApi, contentDraftApi, entityDraftApi, serviceDraftApi, tradeInDraftApi } from '@/lib/api';
import type { TenantFeature } from '@tradeloom/contracts';
import { LEADS_CHANGED_EVENT } from '@/components/chat/chat-lead';
import { planAllows } from '@/lib/plan-features';

const DashboardIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
  </svg>
);

const TradeInIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
  </svg>
);

const EntitiesIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
  </svg>
);

const PagesIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
);

const ServicesIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11.42 15.17L17.25 21A2.652 2.652 0 0021 17.25l-5.877-5.877M11.42 15.17l2.496-3.03c.317-.384.74-.626 1.208-.766M11.42 15.17l-4.655 5.653a2.548 2.548 0 11-3.586-3.586l6.837-5.63m5.108-.233c.55-.164 1.163-.188 1.743-.14a4.5 4.5 0 004.486-6.336l-3.276 3.277a3.004 3.004 0 01-2.25-2.25l3.276-3.276a4.5 4.5 0 00-6.336 4.486c.091 1.076-.071 2.264-.904 2.95l-.102.085m-1.745 1.437L5.909 7.5H4.5L2.25 3.75l1.5-1.5L7.5 4.5v1.409l4.26 4.26m-1.745 1.437l1.745-1.437" />
  </svg>
);

const ChatIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
  </svg>
);

const IntegrationsIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
  </svg>
);

const SettingsIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

// Tradeloom's owner area: the shops on the platform
const OwnerIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
  </svg>
);

// The labels' message keys (src/i18n/messages, `nav`)
type NavLabel = keyof Messages['nav'];

interface NavPage {
  label: NavLabel;
  href: string;
  // A count shown next to the name (drafts waiting for approval, new chat leads)
  badge?: Badge;
  // Shown to admins only, within a section Staff also see
  adminOnly?: boolean;
  // Hidden when the shop's plan has this feature (chat-only shops' Drafts, which a full shop has under Pages)
  hiddenWith?: TenantFeature;
}

type Badge = 'pendingDrafts' | 'newLeads';

interface NavSection {
  label: NavLabel;
  icon: () => React.JSX.Element;
  // The section's pages; the first is where the section's own link goes
  pages: NavPage[];
  // Shown to admins only (the gateway refuses Staff there anyway)
  adminOnly?: boolean;
  // Shown to Tradeloom's operator (super admin) only: platform pages, not one shop's
  platformOnly?: boolean;
}

/**
 * The sidebar: each area once, its setup lists under it (shown while the area is open).
 * Addresses stay as they were, so links and bookmarks keep working.
 */
const SECTIONS: NavSection[] = [
  { label: 'dashboard', icon: DashboardIcon, pages: [{ label: 'dashboard', href: '/dashboard' }] },
  { label: 'tradeIn', icon: TradeInIcon, pages: [{ label: 'tradeIn', href: '/trade-in' }] },
  {
    label: 'entities',
    icon: EntitiesIcon,
    pages: [
      { label: 'allEntities', href: '/entities' },
      { label: 'entityTypes', href: '/entity-types' },
      { label: 'variants', href: '/entity-variants' },
      { label: 'attributes', href: '/entity-attributes' },
    ],
  },
  {
    label: 'pages',
    icon: PagesIcon,
    pages: [
      { label: 'allPages', href: '/nodes' },
      { label: 'drafts', href: '/content-drafts', badge: 'pendingDrafts' },
      { label: 'pageTypes', href: '/node-types' },
      { label: 'pageGroups', href: '/node-groups' },
    ],
  },
  {
    label: 'services',
    icon: ServicesIcon,
    pages: [
      { label: 'allServices', href: '/services' },
      { label: 'serviceTypes', href: '/service-templates' },
      { label: 'customFields', href: '/custom-fields' },
    ],
  },
  // The shop's chatbot (docs/design/chatbot.md): its settings are admin-only at the gateway,
  // its leads are everyday work for Staff too
  {
    label: 'chat',
    icon: ChatIcon,
    pages: [
      { label: 'chatbot', href: '/chat', adminOnly: true },
      { label: 'conversations', href: '/chat/conversations', adminOnly: true },
      { label: 'unanswered', href: '/chat/unanswered', adminOnly: true },
      { label: 'leads', href: '/chat/leads', badge: 'newLeads' },
      { label: 'drafts', href: '/content-drafts?kind=chat', badge: 'pendingDrafts', adminOnly: true, hiddenWith: 'catalog' },
    ],
  },
  {
    label: 'integrations',
    icon: IntegrationsIcon,
    pages: [{ label: 'integrations', href: '/integrations' }],
    adminOnly: true,
  },
  { label: 'settings', icon: SettingsIcon, pages: [{ label: 'settings', href: '/settings' }] },
  // The owner area (docs/design/billing.md § 1): Tradeloom's operator only
  {
    label: 'tradeloom',
    icon: OwnerIcon,
    pages: [
      { label: 'signups', href: '/owner/signups' },
      { label: 'shops', href: '/owner/shops' },
      { label: 'plans', href: '/owner/plans' },
      { label: 'billing', href: '/owner/billing' },
    ],
    platformOnly: true,
  },
];

// An address's query is not part of where it goes (/content-drafts?kind=chat is /content-drafts)
const isOn = (pathname: string, href: string) => {
  const path = href.split('?')[0];
  return pathname === path || pathname.startsWith(path + '/');
};

// The section's page the address is on: the longest match, so /chat/leads is not also /chat
const currentPage = (pathname: string, pages: NavPage[]) =>
  pages
    .filter((page) => isOn(pathname, page.href))
    .sort((a, b) => b.href.length - a.href.length)[0];

/**
 * The chat's leads nobody has answered yet, looked up again on every navigation and when
 * the Leads screen changes a status.
 */
function useNewLeads(pathname: string, hasChat: boolean): number {
  const { getToken } = useAuth();
  const [count, setCount] = useState(0);
  const [changed, setChanged] = useState(0);
  useEffect(() => {
    const onChange = () => setChanged((n) => n + 1);
    window.addEventListener(LEADS_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(LEADS_CHANGED_EVENT, onChange);
  }, []);
  useEffect(() => {
    const token = getToken();
    if (!token || !hasChat) return;
    let cancelled = false;
    chatApi
      .getLeads(token, { status: 'new', limit: 1 })
      .then((page) => {
        if (!cancelled) setCount(page.meta.total);
      })
      // The badge is a hint: without it the Leads page still lists them
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getToken, pathname, hasChat, changed]);
  return hasChat ? count : 0;
}

/**
 * Change sets (pages, services, entities, trade-in prices, the chat's questions and services)
 * waiting for an admin's approval, looked up again on every navigation; only the kinds the
 * shop's plan has, and chat sets only for admins (the Chat screens are theirs).
 */
function usePendingDrafts(pathname: string, features: readonly TenantFeature[], isAdmin: boolean): number {
  const { getToken } = useAuth();
  const [count, setCount] = useState(0);
  const hasCatalog = features.includes('catalog');
  const hasTradeIn = features.includes('trade_in');
  const hasChat = features.includes('chat') && isAdmin;
  const any = hasCatalog || hasChat;
  useEffect(() => {
    const token = getToken();
    if (!token || !any) return;
    let cancelled = false;
    const waiting = { status: 'pending' as const, limit: 1 };
    Promise.all([
      ...(hasCatalog
        ? [
            contentDraftApi.getPage(token, waiting),
            serviceDraftApi.getPage(token, waiting),
            entityDraftApi.getPage(token, waiting),
            ...(hasTradeIn ? [tradeInDraftApi.getPage(token, waiting)] : []),
          ]
        : []),
      ...(hasChat ? [chatDraftApi.getPage(token, waiting)] : []),
    ])
      .then((pages) => {
        if (!cancelled) setCount(pages.reduce((sum, page) => sum + page.meta.total, 0));
      })
      // The badge is a hint: without it the Drafts page still lists them
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getToken, pathname, any, hasCatalog, hasTradeIn, hasChat]);
  return any ? count : 0;
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { user } = useAuth();
  const features = user?.features ?? [];
  const isAdmin = user?.role === 'TENANT_ADMIN' || user?.role === 'SUPER_ADMIN';
  const pendingDrafts = usePendingDrafts(pathname, features, isAdmin);
  const newLeads = useNewLeads(pathname, features.includes('chat'));
  const badges: Record<Badge, number> = { pendingDrafts, newLeads };
  const isPlatformOwner = user?.role === 'SUPER_ADMIN';
  // A section shows when the role may see it and the shop's plan has its screens; within
  // it, only the pages the role may see
  const sections = SECTIONS.filter(
    (section) =>
      (isAdmin || !section.adminOnly) &&
      (isPlatformOwner || !section.platformOnly) &&
      planAllows(features, section.pages[0].href),
  )
    .map((section) => ({
      ...section,
      pages: section.pages.filter(
        (page) => (isAdmin || !page.adminOnly) && !(page.hiddenWith && features.includes(page.hiddenWith)),
      ),
    }))
    .filter((section) => section.pages.length > 0);

  return (
    <nav aria-label={t('main')} className="flex-1 mt-4 px-2 space-y-1">
      {sections.map((section) => {
        const open = section.pages.some((page) => isOn(pathname, page.href));
        const current = currentPage(pathname, section.pages);
        const waiting = section.pages.some((page) => page.badge && badges[page.badge] > 0);
        const hasPages = section.pages.length > 1;
        return (
          <div key={section.label}>
            <Link
              href={section.pages[0].href}
              onClick={onNavigate}
              className={`flex items-center px-4 py-3 text-sm font-medium rounded-lg transition-colors ${
                open && !hasPages
                  ? 'bg-gray-800 text-white'
                  : open
                    ? 'text-white'
                    : 'text-gray-300 hover:bg-gray-800 hover:text-white'
              }`}
            >
              <section.icon />
              <span className="ml-3 flex-1">{t(section.label)}</span>
              {hasPages && !open && waiting && (
                <span className="ml-2 h-2 w-2 rounded-full bg-amber-400" aria-label={t('waiting')} />
              )}
              {/* A section of one page (Staff's Chat: Leads only) shows the page's count itself */}
              {!hasPages && section.pages[0].badge && badges[section.pages[0].badge] > 0 && (
                <span className="ml-2 rounded-full bg-amber-400 px-2 text-xs font-semibold text-gray-900">
                  {badges[section.pages[0].badge]}
                </span>
              )}
            </Link>
            {hasPages && open && (
              <div className="mt-1 mb-2 space-y-0.5">
                {section.pages.map((page) => (
                  <Link
                    key={page.href}
                    href={page.href}
                    onClick={onNavigate}
                    className={`flex items-center pl-12 pr-4 py-2 text-sm rounded-lg transition-colors ${
                      page === current
                        ? 'bg-gray-800 text-white font-medium'
                        : 'text-gray-400 hover:bg-gray-800 hover:text-white'
                    }`}
                  >
                    <span className="flex-1">{t(page.label)}</span>
                    {page.badge && badges[page.badge] > 0 && (
                      <span className="ml-2 rounded-full bg-amber-400 px-2 text-xs font-semibold text-gray-900">
                        {badges[page.badge]}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
