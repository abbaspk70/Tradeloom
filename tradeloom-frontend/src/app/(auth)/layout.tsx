import { LanguageSwitch } from '@/components/auth/LanguageSwitch';
import { CompanyFooter } from '@/components/company/CompanyFooter';

// The sign-in, signup and link pages: one main landmark around each, the language choice
// above, the company's details and links below (once set in the owner area)
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LanguageSwitch />
      <main>{children}</main>
      <footer className="mx-auto max-w-md px-4 pb-8 text-center [&_nav]:justify-center">
        <CompanyFooter tone="light" />
      </footer>
    </>
  );
}
