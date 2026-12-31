import type { Metadata } from 'next';

// Developer pages (the component gallery): not for search engines, no sign-in
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function DevLayout({ children }: { children: React.ReactNode }) {
  return children;
}
