import Link from 'next/link';
import { companyLine, companyLinks, loadCompany } from '@/lib/company';
import { BRAND, LOGIN_URL } from '@/lib/site';

export async function SiteFooter() {
  const company = await loadCompany();
  const line = companyLine(company);
  const documents = companyLinks(company);
  return (
    <footer className="border-t border-stone-200 bg-stone-100">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-10 text-sm text-stone-600 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <p>
            © {new Date().getFullYear()} {BRAND}. Chatten som svarar på dina kunders frågor.
          </p>
          {line && <p className="text-xs text-stone-500">{line}</p>}
        </div>
        <nav aria-label="Sidfot" className="flex flex-wrap gap-x-5 gap-y-2 sm:ml-auto">
          <Link href="/verkstader" className="hover:text-stone-900">
            För verkstäder
          </Link>
          <Link href="/priser" className="hover:text-stone-900">
            Priser
          </Link>
          <Link href="/kontakt" className="hover:text-stone-900">
            Kontakt
          </Link>
          {documents.map((document) => (
            <a key={document.href} href={document.href} className="hover:text-stone-900">
              {document.label}
            </a>
          ))}
          <a href={LOGIN_URL} className="hover:text-stone-900">
            Logga in
          </a>
        </nav>
      </div>
    </footer>
  );
}
