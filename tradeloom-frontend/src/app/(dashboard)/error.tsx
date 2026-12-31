'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import Link from 'next/link';
import { useTranslations } from 'use-intl';
import { reportClientError } from '@/components/frame/ErrorReporter';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { clientErrorReport } from '@/lib/error-report';

/**
 * A screen that broke while rendering (React's error boundary for the dashboard's pages): the
 * frame and its menu stay, the error is reported (gap 4), Try again renders the screen anew
 */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('frame');
  const pathname = usePathname();
  useEffect(() => {
    reportClientError(clientErrorReport('render', error, pathname));
  }, [error, pathname]);
  return (
    <div className="mx-auto max-w-xl py-10 font-sans">
      <Card className="items-start gap-3">
        <h1 className="text-2xl font-semibold">{t('errorTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('errorText')}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={reset}>{t('tryAgain')}</Button>
          <Button asChild variant="outline">
            <Link href="/dashboard">{t('toOverview')}</Link>
          </Button>
        </div>
      </Card>
    </div>
  );
}
