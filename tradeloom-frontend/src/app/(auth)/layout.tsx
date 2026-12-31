import { BRAND_NAME } from '@tradeloom/brand';
import { LanguageSwitch } from '@/components/auth/LanguageSwitch';
import { CompanyFooter } from '@/components/company/CompanyFooter';
import { QueryProvider } from '@/lib/query/query-provider';

// The pages before sign-in (sign-in, signup, the email links, connecting Claude), on the theme
// in light and dark (THEMED_SCREENS): the product's name and the language above, one card in
// the middle, the company's details and links below (once set in the owner area)
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background font-sans text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6">
        <span className="text-lg font-semibold">{BRAND_NAME}</span>
        <LanguageSwitch />
      </header>
      <main id="main" className="flex flex-1 justify-center px-4 py-6 sm:items-center sm:py-12">
        <QueryProvider>{children}</QueryProvider>
      </main>
      <footer className="flex justify-center px-4 pb-8 text-center [&_nav]:justify-center">
        <CompanyFooter />
      </footer>
    </div>
  );
}
