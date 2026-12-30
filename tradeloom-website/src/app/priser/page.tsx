import type { Metadata } from 'next';
import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { PlanCards } from '@/components/PlanCards';
import { loadPlans } from '@/lib/plans';
import { BRAND, signupUrl } from '@/lib/site';

export const metadata: Metadata = {
  title: `Priser: ${BRAND}`,
  description: 'Chat och Chat Pro: priser per månad eller år, exkl. moms. Börja med en gratis provperiod.',
};

const FAQ = [
  {
    question: 'Hur fungerar provperioden?',
    answer: 'Du registrerar dig, lägger in dina priser och provar chatten utan kostnad. Vill du fortsätta väljer du en plan och betalar med kort.',
  },
  {
    question: 'Vad räknas som ett svar?',
    answer: 'Varje meddelande chatten svarar på. Du ser hur många som är använda i kontrollpanelen.',
  },
  {
    question: 'Vad händer om svaren tar slut?',
    answer: 'Du får ett mejl när 80 % är använda. Tar de slut kan du köpa till fler, annars tar chatten emot kundernas kontaktuppgifter tills månaden är slut.',
  },
  {
    question: 'Kan jag byta plan?',
    answer: 'Ja, när du vill. Skillnaden räknas ut per dag, så du betalar bara för det du använder.',
  },
  {
    question: 'Hur betalar jag?',
    answer: 'Med kort, per månad eller per år. Du får en faktura för varje betalning.',
  },
];

export default async function PricingPage() {
  const plans = await loadPlans();

  return (
    <>
      <section className="mx-auto max-w-4xl px-6 pb-16 pt-16 text-center">
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Priser</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-stone-600">
          Börja med en gratis provperiod. Ett nytt jobb i månaden betalar chatten. Priser exkl. moms.
        </p>
      </section>
      <section className="mx-auto max-w-4xl px-6 pb-16">
        {plans ? (
          <PlanCards plans={plans} />
        ) : (
          <p className="text-center">
            <a href={signupUrl('chat')} className="font-medium text-teal-800 underline">
              Se planerna och priserna när du registrerar dig
            </a>
          </p>
        )}
        <div className="mt-8 rounded-3xl border border-stone-200 bg-white p-6 text-sm text-stone-600 md:flex md:items-center md:gap-6">
          <p>
            <strong className="text-stone-900">Fler svar?</strong> Köp till fler svar direkt i kontrollpanelen när du behöver.
          </p>
          <p className="mt-3 md:mt-0">
            <strong className="text-stone-900">Har du en webbutik?</strong> Vi kan också hålla dina priser och sidor i butiken uppdaterade.{' '}
            <Link href="/kontakt" className="font-medium text-teal-800 underline">
              Hör av dig
            </Link>{' '}
            så berättar vi mer.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-6 pb-20">
        <h2 className="text-2xl font-semibold tracking-tight">Frågor om priser</h2>
        <div className="mt-6">
          <Faq items={FAQ} />
        </div>
      </section>
    </>
  );
}
