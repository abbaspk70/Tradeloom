'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'use-intl';
import { DEFAULT_CURRENCY, PASSWORD_MIN_LENGTH } from '@tradeloom/contracts';
import { planFromParam, planIncludes } from '@/components/auth/signup-plan';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, plansApi } from '@/lib/api';
import { formatAmount } from '@/lib/plan-prices';
import { UI_LOCALE_TAGS } from '@/i18n/language';
import type { OfferedPlan } from '@/types';
import { slugifyWithLocale } from 'simply-slugy';
import { ResendConfirmation } from '@/components/auth/ResendConfirmation';
import { SignupTerms } from '@/components/company/SignupTerms';

// useSearchParams needs a Suspense boundary for the static build
export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const t = useTranslations('auth.signup');
  const tc = useTranslations('common');
  const tf = useTranslations('features');
  const language = useLocale();
  const localeTag = UI_LOCALE_TAGS[language];
  const { signup } = useAuth();
  // The plans the owner offers (Plans screen); a link can choose one (/signup?plan=chat),
  // and the operator can change it on approval
  const planParam = useSearchParams().get('plan');
  const [plans, setPlans] = useState<OfferedPlan[] | null>(null);
  const [chosenPlan, setPlan] = useState<string | null>(null);
  const [plansError, setPlansError] = useState('');
  const plan = chosenPlan ?? (plans ? planFromParam(planParam, plans) : null);

  useEffect(() => {
    let cancelled = false;
    plansApi
      .getOffered()
      .then((offered) => {
        if (!cancelled) setPlans(offered);
      })
      .catch(() => {
        if (!cancelled) setPlansError(t('plansFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    firstName: '',
    lastName: '',
    companyName: '',
    companySlug: '',
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  // What a waiting signup waits for: the operator, or the owner's confirmed email
  const [waiting, setWaiting] = useState<'waiting-approval' | 'waiting-email' | null>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));

    // Auto-generate slug from company name using Swedish transliteration
    if (name === 'companyName') {
      const slug = slugifyWithLocale(value, 'sv');
      setFormData((prev) => ({ ...prev, companySlug: slug }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (formData.password !== formData.confirmPassword) {
      setError(tc('passwordsDiffer'));
      return;
    }

    if (formData.password.length < PASSWORD_MIN_LENGTH) {
      setError(tc('passwordMinLength', { count: PASSWORD_MIN_LENGTH }));
      return;
    }

    setIsLoading(true);

    try {
      const result = await signup({
        email: formData.email,
        password: formData.password,
        firstName: formData.firstName,
        lastName: formData.lastName,
        companyName: formData.companyName,
        companySlug: formData.companySlug,
        plan: plan ?? undefined,
        // The owner's language from now on: their emails and screens follow it
        language,
      });
      if (result !== 'signed-in') setWaiting(result);
    } catch (err) {
      console.error('Signup error:', err);
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message || tc('unexpectedError'));
      } else {
        setError(tc('unexpectedError'));
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (waiting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-6 text-center">
          <h1 className="text-3xl font-extrabold text-gray-900">{t('thanksTitle')}</h1>
          <p className="text-gray-700">
            {t.rich(waiting === 'waiting-email' ? 'waitingEmail' : 'waitingApproval', {
              shop: formData.companyName,
              plan: plans?.find((option) => option.key === plan)?.name ?? '',
              email: formData.email,
              strong: (chunks) => <span className="font-medium">{chunks}</span>,
            })}
          </p>
          {waiting === 'waiting-approval' && (
            <p className="text-gray-700">{t('confirmMeanwhile')}</p>
          )}
          <ResendConfirmation email={formData.email} />
          <Link href="/login" className="font-medium text-blue-600 hover:text-blue-500">
            {t('backToSignIn')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h1 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
            {t('title')}
          </h1>
          <p className="mt-2 text-center text-sm text-gray-600">
            {t.rich('haveAccount', {
              link: (chunks) => (
                <Link href="/login" className="font-medium text-blue-600 hover:text-blue-500">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
              {error}
            </div>
          )}

          <fieldset>
            <legend className="block text-sm font-medium text-gray-700">{t('plan')}</legend>
            <div className="mt-2 space-y-2">
              {plansError && <p className="text-sm text-red-700">{plansError}</p>}
              {!plans && !plansError && <p className="text-sm text-gray-500">{t('loadingPlans')}</p>}
              {plans?.map((option) => {
                const price = (interval: 'month' | 'year') => {
                  const found = option.prices.find((p) => p.currency === DEFAULT_CURRENCY && p.interval === interval);
                  return found ? formatAmount(found.amount, DEFAULT_CURRENCY, localeTag) : null;
                };
                const monthly = price('month');
                const yearly = price('year');
                return (
                  <label
                    key={option.key}
                    className={`flex cursor-pointer gap-3 rounded-md border p-3 ${plan === option.key ? 'border-blue-600 bg-blue-50' : 'border-gray-300 bg-white'}`}
                  >
                    <input
                      type="radio"
                      name="plan"
                      value={option.key}
                      checked={plan === option.key}
                      onChange={() => setPlan(option.key)}
                      className="mt-1 h-4 w-4 text-blue-600"
                    />
                    <span className="flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium text-gray-900">{option.name}</span>
                        {monthly && <span className="text-sm text-gray-900">{t('perMonth', { price: monthly })}</span>}
                      </span>
                      <span className="block text-xs text-gray-600">{planIncludes(option, (feature) => tf(feature))}</span>
                      {option.features.includes('chat') && (
                        <span className="block text-xs text-gray-600">
                          {t('chatMessages', { count: option.monthlyMessages })}
                        </span>
                      )}
                      {yearly && <span className="block text-xs text-gray-600">{t('orYearly', { price: yearly })}</span>}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="firstName" className="block text-sm font-medium text-gray-700">{t('firstName')}</label>
                <input id="firstName" name="firstName" type="text" required value={formData.firstName}
                  onChange={handleChange}
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
              </div>
              <div>
                <label htmlFor="lastName" className="block text-sm font-medium text-gray-700">{t('lastName')}</label>
                <input id="lastName" name="lastName" type="text" required value={formData.lastName}
                  onChange={handleChange}
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
              </div>
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700">{tc('email')}</label>
              <input id="email" name="email" type="email" autoComplete="email" required value={formData.email}
                onChange={handleChange}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
            </div>

            <div>
              <label htmlFor="companyName" className="block text-sm font-medium text-gray-700">{t('companyName')}</label>
              <input id="companyName" name="companyName" type="text" required value={formData.companyName}
                onChange={handleChange}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
            </div>

            <div>
              <label htmlFor="companySlug" className="block text-sm font-medium text-gray-700">{t('companySlug')}</label>
              <input id="companySlug" name="companySlug" type="text" required value={formData.companySlug}
                onChange={handleChange} pattern="[a-z0-9\-]+"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
              <p className="mt-1 text-xs text-gray-500">{t('companySlugHint')}</p>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">{tc('password')}</label>
              <input id="password" name="password" type="password" required minLength={PASSWORD_MIN_LENGTH} value={formData.password}
                onChange={handleChange} aria-describedby="password-rule"
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
              <p id="password-rule" className="mt-1 text-xs text-gray-500">{tc('passwordMinLength', { count: PASSWORD_MIN_LENGTH })}</p>
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700">{tc('passwordAgain')}</label>
              <input id="confirmPassword" name="confirmPassword" type="password" required value={formData.confirmPassword}
                onChange={handleChange}
                className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm" />
            </div>
          </div>

          <SignupTerms />

          <button type="submit" disabled={isLoading || !plan}
            className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed">
            {isLoading ? t('creating') : t('submit')}
          </button>
        </form>
      </div>
    </div>
  );
}

