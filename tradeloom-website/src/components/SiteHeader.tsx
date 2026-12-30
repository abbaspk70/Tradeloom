import Link from 'next/link';
import { BRAND, LOGIN_URL, signupUrl } from '@/lib/site';

export function SiteHeader() {
  return (
    <header className="border-b border-stone-200/70 bg-stone-50/80 backdrop-blur">
      <nav aria-label="Huvudmeny" className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-4">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight text-stone-900">
          <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-700 text-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current">
              <path
                fillRule="evenodd"
                d="M10.5 2.4A1.5 1.5 0 1 0 13.5 2.4A1.5 1.5 0 1 0 10.5 2.4ZM11.25 3.9H12.75V6.5H11.25ZM7.5 6.5H16.5A5 5 0 0 1 21.5 11.5V16A5 5 0 0 1 16.5 21H7.5A5 5 0 0 1 2.5 16V11.5A5 5 0 0 1 7.5 6.5ZM9.25 10H14.75A3.75 3.75 0 0 1 18.5 13.75V13.75A3.75 3.75 0 0 1 14.75 17.5H9.25A3.75 3.75 0 0 1 5.5 13.75V13.75A3.75 3.75 0 0 1 9.25 10ZM9.4 12H9.4A1.1 1.1 0 0 1 10.5 13.1V14.4A1.1 1.1 0 0 1 9.4 15.5H9.4A1.1 1.1 0 0 1 8.3 14.4V13.1A1.1 1.1 0 0 1 9.4 12ZM14.6 12H14.6A1.1 1.1 0 0 1 15.7 13.1V14.4A1.1 1.1 0 0 1 14.6 15.5H14.6A1.1 1.1 0 0 1 13.5 14.4V13.1A1.1 1.1 0 0 1 14.6 12Z"
              />
            </svg>
          </span>
          {BRAND}
        </Link>
        <div className="ml-auto flex items-center gap-5 text-sm">
          <Link href="/#sa-fungerar-det" className="hidden text-stone-600 hover:text-stone-900 sm:inline">
            Så fungerar det
          </Link>
          <Link href="/verkstader" className="hidden text-stone-600 hover:text-stone-900 md:inline">
            För verkstäder
          </Link>
          <Link href="/priser" className="text-stone-600 hover:text-stone-900">
            Priser
          </Link>
          <Link href="/kontakt" className="hidden text-stone-600 hover:text-stone-900 md:inline">
            Kontakt
          </Link>
          <a href={LOGIN_URL} className="hidden text-stone-600 hover:text-stone-900 sm:inline">
            Logga in
          </a>
          <a href={signupUrl('chat')} className="rounded-full bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800">
            Prova gratis
          </a>
        </div>
      </nav>
    </header>
  );
}
