'use client';

import { useState } from 'react';
import type { OfferedPlan } from '@tradeloom/contracts';
import { kronor, monthsFree, sekPrice } from '@/lib/plans';
import { signupUrl } from '@/lib/site';

// What each plan gives, in the shop owner's words; the numbers (price, answers, services) come from the plan
const PLAN_TEXT: Record<string, { lead: string; points: string[] }> = {
  chat: {
    lead: 'För verkstaden med en hemsida och en kort prislista.',
    points: [
      'Svarar utifrån dina webbsidor och din egen lista med tjänster och priser',
      'Kunder som vill boka eller köpa blir förfrågningar i din mejl',
      'Bokningsförfrågningar med en tid som passar kunden',
      'Samtal, obesvarade frågor och statistik',
      'Dina färger, din logga och en sammanfattning varje vecka',
    ],
  },
  chat_pro: {
    lead: 'För verkstaden med många modeller och priser.',
    points: [
      'Allt i Chat',
      'Plats för en lång prislista: varje modell och reparation med sitt pris',
      'Hela listan importeras och uppdateras från en fil',
    ],
  },
};

export function PlanCards({ plans }: { plans: OfferedPlan[] }) {
  const [yearly, setYearly] = useState(false);
  const saving = plans.map(monthsFree).find((months) => months !== null) ?? null;

  return (
    <div>
      <div role="radiogroup" aria-label="Betala per" className="mx-auto mb-10 flex w-fit rounded-full bg-stone-200/70 p-1 text-sm">
        {[false, true].map((option) => (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={yearly === option}
            onClick={() => setYearly(option)}
            className={`rounded-full px-5 py-2 font-medium ${yearly === option ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'}`}
          >
            {option ? `Per år${saving ? ` (${saving} månader gratis)` : ''}` : 'Per månad'}
          </button>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {plans.map((plan, index) => {
          const price = sekPrice(plan, yearly ? 'year' : 'month');
          const text = PLAN_TEXT[plan.key];
          const highlighted = index === plans.length - 1 && plans.length > 1;
          return (
            <article
              key={plan.key}
              className={`flex flex-col rounded-3xl border bg-white p-8 ${highlighted ? 'border-teal-700 shadow-lg shadow-teal-900/10' : 'border-stone-200'}`}
            >
              <h3 className="text-xl font-semibold text-stone-900">{plan.name}</h3>
              {text && <p className="mt-1 text-sm text-stone-600">{text.lead}</p>}
              <p className="mt-6 flex items-baseline gap-1.5">
                <span className="text-4xl font-semibold tracking-tight text-stone-900">{price === null ? '–' : kronor(price)}</span>
                <span className="text-sm text-stone-500">/ {yearly ? 'år' : 'månad'}</span>
              </p>
              <p className="mt-1 text-xs text-stone-500">exkl. moms</p>
              <ul className="mt-6 flex-1 space-y-3 text-sm text-stone-700">
                <li className="flex gap-2">
                  <Check />
                  <span>
                    <strong className="font-semibold">{new Intl.NumberFormat('sv-SE').format(plan.monthlyMessages)} svar</strong> i månaden
                  </span>
                </li>
                <li className="flex gap-2">
                  <Check />
                  <span>
                    Upp till <strong className="font-semibold">{new Intl.NumberFormat('sv-SE').format(plan.chatServices)} tjänster</strong> med pris
                  </span>
                </li>
                {text?.points.map((point) => (
                  <li key={point} className="flex gap-2">
                    <Check />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <a
                href={signupUrl(plan.key)}
                className={`mt-8 rounded-full px-5 py-3 text-center text-sm font-medium ${highlighted ? 'bg-teal-700 text-white hover:bg-teal-800' : 'bg-stone-900 text-white hover:bg-stone-800'}`}
              >
                Prova {plan.name} gratis
              </a>
            </article>
          );
        })}
      </div>
    </div>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 h-4 w-4 flex-none fill-teal-700">
      <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z" />
    </svg>
  );
}
