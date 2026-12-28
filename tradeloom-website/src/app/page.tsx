import Link from 'next/link';
import { ExampleChat } from '@/components/ExampleChat';
import { Faq } from '@/components/Faq';
import { PlanCards } from '@/components/PlanCards';
import { loadPlans } from '@/lib/plans';
import { BRAND, signupUrl } from '@/lib/site';

// Built ahead and refreshed hourly (the prices follow the Plans screen)
export const revalidate = 3600;

const STEPS = [
  {
    title: 'Lägg in dina priser och sidor',
    text: 'Chatten läser din hemsida och din prislista. Du ser exakt vad den vet och kan lägga till egna frågor och svar.',
  },
  {
    title: 'Klistra in en rad på din hemsida',
    text: 'En rad kod, så syns chatten i ditt hörn med dina färger och din logga. Fungerar med de flesta hemsidor.',
  },
  {
    title: 'Få svar och nya kunder',
    text: 'Chatten svarar direkt, även på kvällar och helger. Den som vill boka lämnar sina uppgifter, som kommer till din mejl.',
  },
];

const QUESTIONS = [
  'Vad kostar ett skärmbyte på en iPhone 13?',
  'Har ni öppet på lördag?',
  'Hur lång tid tar ett batteribyte?',
  'Var ligger er butik?',
  'Kan jag lämna in min telefon i dag?',
  'Lagar ni Samsung också?',
];

const PROMISES = [
  {
    title: 'Svarar bara utifrån det du lagt in',
    text: 'Inga gissningar: chatten använder dina priser, sidor och öppettider, inget annat.',
  },
  {
    title: 'Hittar aldrig på ett pris',
    text: 'Finns priset inte i din prislista säger chatten det och erbjuder att ni hör av er.',
  },
  {
    title: 'Det den inte kan svara på blir en förfrågan',
    text: 'Kunden lämnar namn och nummer, och du får frågan i mejlen och i kontrollpanelen.',
  },
];

const FAQ = [
  {
    question: 'Behöver jag kunna något tekniskt?',
    answer: 'Nej. Du lägger in din hemsida och dina priser i ett enkelt formulär och klistrar in en rad kod på hemsidan, eller ber den som gjort din hemsida att göra det.',
  },
  {
    question: 'Vad händer när chatten inte kan svara?',
    answer: 'Den säger att den inte vet och erbjuder kunden att lämna sina uppgifter. Du får förfrågan med hela samtalet, så du vet vad kunden undrade.',
  },
  {
    question: 'Vilket språk svarar chatten på?',
    answer: 'På det språk kunden skriver på, även om dina priser och sidor är på svenska.',
  },
  {
    question: 'Var sparas samtalen?',
    answer: 'I kontrollpanelen, så länge du bestämmer. En kund som vill bli raderad tas bort med ett klick.',
  },
  {
    question: 'Kan jag avsluta när jag vill?',
    answer: 'Ja. Månadsplanen avslutas när du vill och gäller till periodens slut.',
  },
];

export default async function HomePage() {
  const plans = await loadPlans();

  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-16 md:grid-cols-[1.15fr_1fr] md:pt-24">
        <div>
          <p className="mb-4 inline-block rounded-full bg-teal-100 px-3 py-1 text-xs font-medium text-teal-800">För reparationsverkstäder</p>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight text-stone-900 md:text-5xl">
            Chatten som svarar på kundernas frågor, även när du inte hinner.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-stone-600">
            {BRAND} svarar på pris- och öppettidsfrågor på din hemsida dygnet runt, med dina egna priser, och skickar dig kunderna som vill boka.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={signupUrl('chat')} className="rounded-full bg-teal-700 px-6 py-3 font-medium text-white hover:bg-teal-800">
              Prova gratis
            </a>
            <Link href="/priser" className="rounded-full border border-stone-300 px-6 py-3 font-medium text-stone-800 hover:bg-white">
              Se priser
            </Link>
          </div>
          <p className="mt-4 text-sm text-stone-500">Gratis provperiod. En rad kod på din hemsida, inget att installera.</p>
        </div>
        <div className="flex justify-center md:justify-end">
          <ExampleChat />
        </div>
      </section>

      <section id="sa-fungerar-det" className="border-y border-stone-200 bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-semibold tracking-tight">Igång på en eftermiddag</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-700 font-semibold text-white">
                  {index + 1}
                </span>
                <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-stone-600">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="text-3xl font-semibold tracking-tight">Frågorna du annars svarar på i telefon</h2>
        <p className="mt-3 max-w-2xl text-stone-600">Samma tio frågor, varje dag. Nu svarar chatten, med rätt pris, medan du jobbar.</p>
        <ul className="mt-8 flex flex-wrap gap-3">
          {QUESTIONS.map((question) => (
            <li key={question} className="rounded-2xl rounded-bl-md border border-stone-200 bg-white px-4 py-2.5 text-stone-700">
              {question}
            </li>
          ))}
        </ul>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {PROMISES.map((promise) => (
            <div key={promise.title} className="rounded-3xl bg-stone-100 p-6">
              <h3 className="font-semibold">{promise.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">{promise.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-stone-200 bg-white py-20">
        <div className="mx-auto max-w-4xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Ett nytt jobb i månaden betalar chatten</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-stone-600">Börja med en gratis provperiod. Priser exkl. moms.</p>
          <div className="mt-10">
            {plans ? (
              <PlanCards plans={plans} />
            ) : (
              <p className="text-center">
                <a href={signupUrl('chat')} className="font-medium text-teal-800 underline">
                  Se planerna och priserna när du registrerar dig
                </a>
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-20">
        <h2 className="text-3xl font-semibold tracking-tight">Vanliga frågor</h2>
        <div className="mt-8">
          <Faq items={FAQ} />
        </div>
      </section>

      <section className="px-6 pb-20">
        <div className="mx-auto max-w-6xl rounded-3xl bg-teal-800 px-8 py-14 text-center text-white">
          <h2 className="text-3xl font-semibold tracking-tight">Låt chatten ta nästa fråga</h2>
          <p className="mx-auto mt-3 max-w-xl text-teal-100">Lägg in dina priser i dag och se chatten svara med dem innan du sätter den på hemsidan.</p>
          <a href={signupUrl('chat')} className="mt-8 inline-block rounded-full bg-white px-6 py-3 font-medium text-teal-900 hover:bg-teal-50">
            Prova gratis
          </a>
        </div>
      </section>
    </>
  );
}
