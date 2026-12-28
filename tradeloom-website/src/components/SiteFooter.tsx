import Link from 'next/link';
import { BRAND, LOGIN_URL } from '@/lib/site';

export function SiteFooter() {
  return (
    <footer className="border-t border-stone-200 bg-stone-100">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-10 text-sm text-stone-600 sm:flex-row sm:items-center">
        <p>
          © {new Date().getFullYear()} {BRAND}. Chatten som svarar på dina kunders frågor.
        </p>
        <nav aria-label="Sidfot" className="flex gap-5 sm:ml-auto">
          <Link href="/priser" className="hover:text-stone-900">
            Priser
          </Link>
          <a href={LOGIN_URL} className="hover:text-stone-900">
            Logga in
          </a>
        </nav>
      </div>
    </footer>
  );
}
