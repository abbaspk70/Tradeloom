'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale } from 'use-intl';
import { AppFrame } from '@/components/frame/AppFrame';
import { LockedScreen } from '@/components/frame/LockedScreen';
import { useOfferedPlans, useViewer } from '@/components/frame/use-frame-data';
import { BillingBanner } from '@/components/layout/BillingBanner';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { switchUiLanguage } from '@/i18n/use-ui-language';
import { lockOffer } from '@/lib/menu';
import { isAdmin } from '@/lib/permissions';
import { featuresOfPath, planAllows } from '@/lib/plan-features';
import { QueryProvider } from '@/lib/query/query-provider';

function DashboardContent({ children }: { children: React.ReactNode }) {
  const { user, getToken } = useAuth();
  const pathname = usePathname();
  const viewer = useViewer();
  const offered = useOfferedPlans(viewer);
  if (!user || !viewer) return null;

  // A screen of a feature the shop's plan lacks (docs/design/chatbot.md § 1): what it does
  // and how to get it for an admin (gap 6), that it is not in the package for Staff
  let content = children;
  if (!planAllows(user.features, pathname)) {
    const feature = featuresOfPath(pathname)?.find((candidate) => !user.features.includes(candidate)) ?? null;
    content = <LockedScreen feature={feature} offer={feature ? lockOffer(feature, offered) : null} admin={isAdmin(viewer)} />;
  }
  return (
    // A trial's days left, a failed payment or an ended plan: billing is the admins'
    <AppFrame banner={user.role === 'TENANT_ADMIN' ? <BillingBanner getToken={getToken} /> : null}>{content}</AppFrame>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const locale = useLocale();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.push('/login');
  }, [isLoading, isAuthenticated, router]);

  // The person's own language (Settings → Profile) wins over this browser's: shown at once
  // after sign-in, also on another device
  const chosenLanguage = user?.language;
  useEffect(() => {
    if (chosenLanguage && chosenLanguage !== locale) switchUiLanguage(chosenLanguage);
  }, [chosenLanguage, locale]);

  if (isLoading) {
    return (
      <div className="flex min-h-dvh bg-background">
        <div className="hidden w-64 flex-col gap-3 border-r border-border bg-card p-5 lg:flex">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="mt-4 h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
        <div className="flex flex-1 flex-col gap-4 p-6">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }
  if (!isAuthenticated) return null;

  return (
    <QueryProvider>
      <DashboardContent>{children}</DashboardContent>
    </QueryProvider>
  );
}
