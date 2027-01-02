import type { Metadata } from 'next';
import Link from 'next/link';
import { ExampleChat, type ExampleMessage } from '@/components/ExampleChat';
import { BRAND, signupUrl } from '@/lib/site';

export const metadata: Metadata = {
  title: `För reparationsverkstäder: ${BRAND}`,
  description:
    'Chatten svarar med dina priser per modell och reparation, tar emot bokningsförfrågningar som du bekräftar och vet varje butiks öppettider.',
};

// What the chat says on a repair shop's site: a price from the shop's list, then a booking
// request (never a booking: the shop confirms it). The prices are made up; the card says so.
const BOOKING: ExampleMessage[] = [
  { from: 'visitor', text: 'Vad kostar ett batteribyte på Samsung Galaxy S22?' },
  { from: 'bot', text: 'Ett batteribyte på Galaxy S22 kostar 895 kr och tar ungefär 45 minuter. Vill du lämna in telefonen?' },
  { from: 'visitor', text: 'Ja, i morgon efter jobbet.' },
  { from: 'bot', text: 'Skriv ditt namn, ditt nummer och vilken tid som passar, så bekräftar verkstaden tiden.' },
];

const FEATURES = [
  {
    title: 'Priser per modell och reparation',
    text: 'Lägg in dina reparationer med fast pris, från-pris eller pris efter felsökning. Listan importeras från en fil, och med Chat Pro får den plats även med tusentals modeller och reparationer.',
  },
  {
    title: 'Bokningsförfrågningar som du bekräftar',
    text: 'Kunden skriver vilken tid som passar. Du bekräftar i kontrollpanelen och kunden får ett mejl. Har du redan ett bokningssystem länkar chatten dit i stället.',
  },
  {
    title: 'Flera butiker',
    text: 'Chatten vet varje butiks adress och öppettider, kunden väljer butik och du ser förfrågningarna per butik.',
  },
  {
    title: 'Det chatten inte kunde svara på',
    text: 'Du ser vilka frågor kunderna ställde som chatten saknade svar på, och lägger till svaret en gång.',
  },
  {
    title: 'Kundens eget språk',
    text: 'Chatten svarar på det språk kunden skriver på, även när dina priser och sidor är på svenska.',
  },
  {
    title: 'Veckan i ett mejl',
    text: 'Varje måndag får du veckans samtal och förfrågningar sammanfattade, så du ser vad chatten gjort.',
  },
];

export default function RepairShopsPage() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-20 pt-16 md:grid-cols-[1.15fr_1fr] md:pt-24">
        <div>
          <p className="mb-4 inline-block rounded-full bg-teal-100 px-3 py-1 text-xs font-medium text-teal-800">För mobil- och datorverkstäder</p>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight text-stone-900 md:text-5xl">
            Kunderna frågar vad det kostar. Chatten vet.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-stone-600">
            Skärmbyte, batteri, laddport: {BRAND} svarar med dina priser för varje modell och tar emot kunderna som vill lämna in, medan du står vid bänken.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={signupUrl('chat')} className="rounded-full bg-teal-700 px-6 py-3 font-medium text-white hover:bg-teal-800">
              Prova gratis
            </a>
            <Link href="/priser" className="rounded-full border border-stone-300 px-6 py-3 font-medium text-stone-800 hover:bg-white">
              Se priser
            </Link>
          </div>
        </div>
        <div className="flex justify-center md:justify-end">
          <ExampleChat messages={BOOKING} caption="Exempel: en bokningsförfrågan som verkstaden sedan bekräftar." />
        </div>
      </section>

      <section className="border-y border-stone-200 bg-white py-20">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-3xl font-semibold tracking-tight">Byggd för hur en verkstad jobbar</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="rounded-3xl bg-stone-100 p-6">
                <h3 className="font-semibold">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">{feature.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-6 py-20">
        <div className="rounded-3xl border border-stone-200 bg-white p-8 md:flex md:items-center md:gap-8">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Har du en webbutik?</h2>
            <p className="mt-3 leading-relaxed text-stone-600">
              Vi kan också hålla dina priser och reparationssidor i webbutiken uppdaterade, och chatten kan uppskatta vad kunden får för sin gamla telefon vid inbyte. Det börjar med ett samtal.
            </p>
          </div>
          <Link href="/kontakt" className="mt-6 inline-block shrink-0 rounded-full border border-stone-300 px-6 py-3 font-medium text-stone-800 hover:bg-stone-50 md:mt-0">
            Hör av dig
          </Link>
        </div>
      </section>

      <section className="px-6 pb-20">
        <div className="mx-auto max-w-6xl rounded-3xl bg-teal-800 px-8 py-14 text-center text-white">
          <h2 className="text-3xl font-semibold tracking-tight">Lägg in dina reparationer i dag</h2>
          <p className="mx-auto mt-3 max-w-xl text-teal-100">Prova chatten med dina egna priser innan du sätter den på hemsidan.</p>
          <a href={signupUrl('chat')} className="mt-8 inline-block rounded-full bg-white px-6 py-3 font-medium text-teal-900 hover:bg-teal-50">
            Prova gratis
          </a>
        </div>
      </section>
    </>
  );
}
