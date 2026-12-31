import type { Metadata } from 'next';
import { loadCompany } from '@/lib/company';
import { BRAND, CHAT_KEY, PREVIEW, signupUrl } from '@/lib/site';

export const metadata: Metadata = {
  title: `Kontakt: ${BRAND}`,
  description: `Frågor om ${BRAND}, en webbutik som ska hållas uppdaterad eller hjälp att komma igång: skriv till oss.`,
};

const REASONS = [
  {
    title: 'Du har en webbutik',
    text: 'Vi kan hålla priser, reparationssidor och inbyte i webbutiken uppdaterade. Det säljs inte här på sidan, så vi börjar med ett samtal om din butik.',
  },
  {
    title: 'Du undrar något innan du börjar',
    text: 'Om priser, vad chatten kan svara på eller hur den fungerar på din hemsida.',
  },
  {
    title: 'Du har fastnat',
    text: 'När du lägger in priser eller sätter chatten på hemsidan och inte kommer vidare.',
  },
];

// Our own chat takes the visitor's details as a lead (its contact form); the address is the
// company's support address once it is set (the owner area's company details). No form of
// our own: no cookies, no personal data on this site.
export default async function ContactPage() {
  const contactEmail = (await loadCompany()).supportEmail;
  return (
    <>
      <section className="mx-auto max-w-4xl px-6 pb-12 pt-16 text-center">
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Kontakt</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-stone-600">Skriv till oss, så hör vi av oss.</p>
      </section>

      <section className="mx-auto grid max-w-4xl gap-6 px-6 pb-16 md:grid-cols-2">
        {CHAT_KEY && (
          <div className="rounded-3xl border border-stone-200 bg-white p-6">
            <h2 className="text-lg font-semibold">Chatta med oss</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Chatten svarar direkt. Vill du att vi hör av oss lämnar du dina uppgifter i den.
            </p>
            {/* Our chat's script opens its window for an element with data-chat-open */}
            <button type="button" data-chat-open className="mt-5 rounded-full bg-teal-700 px-5 py-2.5 font-medium text-white hover:bg-teal-800">
              Öppna chatten
            </button>
          </div>
        )}
        {contactEmail && (
          <div className="rounded-3xl border border-stone-200 bg-white p-6">
            <h2 className="text-lg font-semibold">E-post</h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">Skriv vad det gäller, så svarar vi på mejlen.</p>
            <a href={`mailto:${contactEmail}`} className="mt-5 inline-block font-medium text-teal-800 underline">
              {contactEmail}
            </a>
          </div>
        )}
        {!CHAT_KEY && !contactEmail && PREVIEW && (
          <p className="rounded-3xl border border-dashed border-stone-300 p-6 text-sm text-stone-600 md:col-span-2">
            Granskningskopia: här visas chatten (NEXT_PUBLIC_CHAT_KEY) och e-postadressen (företagsuppgifterna i ägarytan) när de är satta.
          </p>
        )}
      </section>

      <section className="mx-auto max-w-4xl px-6 pb-20">
        <h2 className="text-2xl font-semibold tracking-tight">Vanliga skäl att höra av sig</h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          {REASONS.map((reason) => (
            <div key={reason.title} className="rounded-3xl bg-stone-100 p-6">
              <h3 className="font-semibold">{reason.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">{reason.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-10 text-center text-stone-600">
          Vill du hellre prova själv?{' '}
          <a href={signupUrl('chat')} className="font-medium text-teal-800 underline">
            Börja gratis
          </a>
        </p>
      </section>
    </>
  );
}
