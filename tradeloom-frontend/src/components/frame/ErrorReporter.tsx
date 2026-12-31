'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { clientErrorApi } from '@/lib/api';
import { clientErrorReport, createErrorReporter } from '@/lib/error-report';

/** One reporter per page load: each kind of error sent once (src/lib/error-report.ts) */
export const reportClientError = createErrorReporter(clientErrorApi.report);

/** Reports the window's errors and unhandled rejections while the frame is shown (gap 4) */
export function ErrorReporter() {
  const pathname = usePathname();
  const path = useRef(pathname);
  useEffect(() => {
    path.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const onError = (event: ErrorEvent) => reportClientError(clientErrorReport('error', event.error ?? event.message, path.current, event.filename ?? ''));
    const onRejection = (event: PromiseRejectionEvent) => reportClientError(clientErrorReport('rejection', event.reason, path.current));
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);
  return null;
}
