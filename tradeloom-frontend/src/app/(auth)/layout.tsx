import { LanguageSwitch } from '@/components/auth/LanguageSwitch';

// The sign-in, signup and link pages: one main landmark around each, the language choice above
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LanguageSwitch />
      <main>{children}</main>
    </>
  );
}
