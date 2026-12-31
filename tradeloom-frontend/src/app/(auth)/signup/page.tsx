'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import type { UiLanguage } from '@tradeloom/contracts';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useLocale, useTranslations } from 'use-intl';
import { AuthCard, AuthNotice } from '@/components/auth/AuthCard';
import {
  EMPTY_SIGNUP_ACCOUNT,
  SIGNUP_STEPS,
  signupAccountFormSchema,
  signupCompanyFormSchema,
  signupErrorStep,
  toSignupRequest,
  type SignupAccountForm,
  type SignupCompanyForm,
  type SignupStep,
} from '@/components/auth/auth-forms';
import { NewPasswordFields } from '@/components/auth/NewPasswordFields';
import { ResendConfirmation } from '@/components/auth/ResendConfirmation';
import { SignupPlanStep } from '@/components/auth/SignupPlanStep';
import { planFromParam } from '@/components/auth/signup-plan';
import { SignupSteps } from '@/components/auth/SignupSteps';
import { apiErrorText, useAuthFormMessages } from '@/components/auth/use-auth-form-messages';
import { SignupTerms } from '@/components/company/SignupTerms';
import { Button } from '@/components/ui/button';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, plansApi } from '@/lib/api';

const footLink = 'font-medium text-accent-foreground underline-offset-4 hover:underline';

// useSearchParams needs a Suspense boundary for the static build
export default function SignupPage() {
  return (
    <Suspense>
      <Signup />
    </Suspense>
  );
}

/**
 * Signup in three steps (docs/design/dashboard-redesign.md → Directions): the plan, the
 * person's account, the company. No address of its own: the API makes it from the company's
 * name. The shop then waits for approval or for its owner's confirmed email.
 */
function Signup() {
  const t = useTranslations('auth.signup');
  const tc = useTranslations('common');
  const language = useLocale() as UiLanguage;
  const { signup } = useAuth();
  const messages = useAuthFormMessages();

  // The plans the owner offers (Plans screen); a link can choose one (/signup?plan=chat)
  const planParam = useSearchParams().get('plan');
  const plans = useQuery({ queryKey: ['plans', 'offered'], queryFn: plansApi.getOffered, staleTime: 60 * 60_000 });
  const [chosenPlan, setChosenPlan] = useState<string | null>(null);
  const plan = chosenPlan ?? (plans.data ? planFromParam(planParam, plans.data) : null);
  const [planError, setPlanError] = useState('');

  const accountSchema = useMemo(() => signupAccountFormSchema(messages), [messages]);
  const companySchema = useMemo(() => signupCompanyFormSchema(messages), [messages]);
  const account = useForm<SignupAccountForm>({ resolver: zodResolver(accountSchema), defaultValues: EMPTY_SIGNUP_ACCOUNT });
  const company = useForm<SignupCompanyForm>({ resolver: zodResolver(companySchema), defaultValues: { companyName: '' } });

  const [step, setStep] = useState<SignupStep>('plan');
  const [error, setError] = useState('');
  // What a waiting signup waits for: the operator, or the owner's confirmed email
  const [waiting, setWaiting] = useState<'waiting-approval' | 'waiting-email' | null>(null);

  // A new step: its heading takes the focus, so a screen reader hears where it is
  const heading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  const stepIndex = SIGNUP_STEPS.indexOf(step);
  const back = () => setStep(SIGNUP_STEPS[stepIndex - 1]);

  const nextFromPlan = () => {
    if (!plan) {
      setPlanError(t('planMissing'));
      return;
    }
    setPlanError('');
    setStep('account');
  };
  const nextFromAccount = account.handleSubmit(() => setStep('company'));

  const submit = company.handleSubmit(async (companyForm) => {
    if (!plan) return;
    setError('');
    try {
      const result = await signup(toSignupRequest(plan, account.getValues(), companyForm, language));
      if (result !== 'signed-in') setWaiting(result);
    } catch (err) {
      const text = apiErrorText(err, tc('unexpectedError'));
      // The error under the field it is about, on its own step
      const where = signupErrorStep(err instanceof ApiError ? err.code : undefined);
      if (where === 'account') {
        setStep('account');
        account.setError('email', { message: text });
      } else if (where === 'plan') {
        setStep('plan');
        setPlanError(text);
      } else {
        setError(text);
      }
    }
  });

  if (waiting) {
    const email = account.getValues('email');
    return (
      <AuthNotice
        tone="info"
        title={t('thanksTitle')}
        actions={
          <>
            <ResendConfirmation email={email} />
            <Button asChild variant="ghost">
              <Link href="/login">{t('backToSignIn')}</Link>
            </Button>
          </>
        }
      >
        <p>
          {t.rich(waiting === 'waiting-email' ? 'waitingEmail' : 'waitingApproval', {
            shop: company.getValues('companyName'),
            plan: plans.data?.find((option) => option.key === plan)?.name ?? '',
            email,
            strong: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
          })}
        </p>
        {waiting === 'waiting-approval' && <p>{t('confirmMeanwhile')}</p>}
      </AuthNotice>
    );
  }

  const stepHeading = (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-medium text-muted-foreground">{t('stepOf', { step: stepIndex + 1, total: SIGNUP_STEPS.length })}</p>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        {t(`steps.${step}`)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(`${step}Intro`)}</p>
    </div>
  );
  const actions = (primary: React.ReactNode) => (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
      {stepIndex > 0 ? (
        <Button type="button" variant="ghost" onClick={back}>
          <ArrowLeft aria-hidden="true" />
          {t('back')}
        </Button>
      ) : (
        <span className="hidden sm:block" />
      )}
      {primary}
    </div>
  );

  return (
    <AuthCard
      wide
      title={t('title')}
      description={t.rich('haveAccount', {
        link: (chunks) => (
          <Link href="/login" className={footLink}>
            {chunks}
          </Link>
        ),
      })}
    >
      <SignupSteps current={step} />

      {step === 'plan' && (
        <div className="flex flex-col gap-5">
          {stepHeading}
          <SignupPlanStep plans={plans.data} failed={plans.isError} value={plan} onChange={setChosenPlan} error={planError} />
          {actions(
            <Button type="button" size="lg" onClick={nextFromPlan} disabled={!plans.data}>
              {t('next')}
            </Button>,
          )}
        </div>
      )}

      {step === 'account' && (
        <Form {...account}>
          <form onSubmit={nextFromAccount} noValidate className="flex flex-col gap-5">
            {stepHeading}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={account.control}
                name="firstName"
                render={({ field }) => (
                  <FormItem label={t('firstName')}>
                    <Input autoComplete="given-name" {...field} />
                  </FormItem>
                )}
              />
              <FormField
                control={account.control}
                name="lastName"
                render={({ field }) => (
                  <FormItem label={t('lastName')}>
                    <Input autoComplete="family-name" {...field} />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={account.control}
              name="email"
              render={({ field }) => (
                <FormItem label={tc('email')}>
                  <Input type="email" autoComplete="email" {...field} />
                </FormItem>
              )}
            />
            <NewPasswordFields control={account.control} passwordLabel={tc('password')} confirmLabel={tc('passwordAgain')} />
            {actions(
              <Button type="submit" size="lg">
                {t('next')}
              </Button>,
            )}
          </form>
        </Form>
      )}

      {step === 'company' && (
        <Form {...company}>
          <form onSubmit={submit} noValidate className="flex flex-col gap-5">
            {stepHeading}
            <FormField
              control={company.control}
              name="companyName"
              render={({ field }) => (
                <FormItem label={t('companyName')} description={t('companyNameHelp')}>
                  <Input autoComplete="organization" {...field} />
                </FormItem>
              )}
            />
            <SignupTerms />
            <FormError>{error}</FormError>
            {actions(
              <Button type="submit" size="lg" loading={company.formState.isSubmitting}>
                {t('submit')}
              </Button>,
            )}
          </form>
        </Form>
      )}
    </AuthCard>
  );
}
