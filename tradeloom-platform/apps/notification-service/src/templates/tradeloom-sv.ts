import { BRAND_NAME } from '@tradeloom/brand';
import type { TradeloomLanguage } from './tradeloom';

// Tradeloom's own emails in Swedish (docs/design/languages.md, step 3; terms from
// docs/design/glossary.md, "du" throughout). Written for Swedish readers from the meaning,
// not word for word from the English file; tradeloom.spec.ts checks both have the same
// kinds and placeholders.

export const TRADELOOM_SV: TradeloomLanguage = {
  locale: 'sv-SE',
  texts: {
    password_reset: {
      subject: `Återställ ditt lösenord till ${BRAND_NAME}`,
      body: `Någon har bett om att få återställa lösenordet till ditt ${BRAND_NAME}-konto ({email}).

Återställ det här: {reset_link}

Länken fungerar en gång, i 1 timme.

Om det inte var du kan du strunta i det här mejlet; ditt lösenord är kvar som det är.`,
    },
    team_invite: {
      subject: `{inviter_name} har bjudit in dig till {shop_name} i ${BRAND_NAME}`,
      body: `Hej {first_name}!

{inviter_name} har bjudit in dig att arbeta med {shop_name} i ${BRAND_NAME}.

Tacka ja och välj ditt lösenord här: {invite_link}

Länken fungerar en gång, i 7 dagar.

Om du inte väntade dig det här kan du strunta i mejlet.`,
    },
    signup_review_alert: {
      subject: `Ny registrering i ${BRAND_NAME}: {shop_name}`,
      body: `{owner_name} ({owner_email}) har registrerat {shop_name} i ${BRAND_NAME}, paket {plan}.

{what_now} {signups_link}`,
    },
    demo_interest_alert: {
      subject: `{shop_name} vill ha sin demo i ${BRAND_NAME}`,
      body: `{name} ({email}, {phone}) bad om demon för {shop_name} via dess länk.

{message}

Kontrollera att det är butikens ägare och lämna sedan över: {demo_link}`,
    },
    signup_approved: {
      subject: `Ditt ${BRAND_NAME}-konto är godkänt`,
      body: `Hej {first_name}!

{shop_name} är godkänt i ${BRAND_NAME}. Logga in här: {login_link}`,
    },
    signup_received: {
      subject: `Vi har fått din registrering av {shop_name} i ${BRAND_NAME}`,
      body: `Hej {first_name}!

Tack för att du registrerade {shop_name} i ${BRAND_NAME}. {next_step}

Länken fungerar en gång, i 7 dagar.

Om du inte har registrerat dig kan du strunta i det här mejlet.`,
    },
    email_confirm: {
      subject: `Bekräfta din e-postadress för ${BRAND_NAME}`,
      body: `Hej {first_name}!

Bekräfta e-postadressen till ditt ${BRAND_NAME}-konto här: {confirm_link}

Länken fungerar en gång, i 7 dagar.

Om du inte har bett om det här kan du strunta i mejlet.`,
    },
    chat_usage_alert: {
      subject:
        '{shop_name}: chatten har använt {percent} % av meddelandena för {month}',
      body: `Chatten på webbplatsen för {shop_name} har svarat på {messages} av de {allowance} meddelanden som ditt paket ger för {month}.

{what_now}

Se chattens användning: {usage_link}`,
    },
    chat_weekly_summary: {
      subject: '{shop_name}: din chatt förra veckan ({week})',
      body: `Så här gick det för chatten på webbplatsen för {shop_name} under veckan {week}.

**{answers}**

{leads}

{not_answered}

{month_usage}

Se förfrågningarna: {leads_link}

Du får det här mejlet varje måndag när chatten har haft besökare. Vill du inte ha det stänger du av Veckosammanfattning under Chatt → Inställningar: {settings_link}`,
    },
    chat_price_list_problem: {
      subject: '{shop_name}: chattens prislista uppdaterades inte',
      body: `{why}

Till dess svarar chatten med de priser den hade. Se vad som hände och läs listan igen under Chatt → Kunskap: {knowledge_link}

Du får det här mejlet en gång; chatten försöker igen varje natt.`,
    },
    billing_trial_ending: {
      subject: `{shop_name}: din provperiod i ${BRAND_NAME} slutar {ends_on}`,
      body: `Din provperiod av {plan_name} för {shop_name} slutar {ends_on}.

Välj ett paket så fortsätter allt att fungera: {billing_link}

Utan paket sparar ${BRAND_NAME} ditt företags uppgifter, men skärmarna stängs och chatten på din webbplats tar bara emot förfrågningar (som skickas till dig via e-post) tills du väljer ett.`,
    },
    billing_payment_failed: {
      subject: `{shop_name}: vi kunde inte dra betalningen för ${BRAND_NAME}`,
      body: `Betalningen för {plan_name} för {shop_name} misslyckades.

Uppdatera ditt kort under Hantera betalning: {billing_link}

Ditt paket fortsätter att fungera i {grace_days} dagar. Misslyckas betalningen fortfarande då avslutas paketet; ditt företags uppgifter sparas.`,
    },
    billing_access_ended: {
      subject: `{shop_name}: ditt paket i ${BRAND_NAME} har avslutats`,
      body: `{why}

{data_kept} Om ditt paket hade chatten tar chatten på din webbplats nu bara emot förfrågningar, som skickas till dig via e-post, utan att svara på frågor.

Välj ett paket för att börja igen: {billing_link}`,
    },
    billing_pack_bought: {
      subject: '{shop_name}: {messages} extra chattmeddelanden för {month}',
      body: `{messages} extra chattmeddelanden har lagts till i chatten för {shop_name} för {month}. Chatten svarar igen direkt om den hade använt alla sina meddelanden.

Stripe skickar kvitto och faktura separat. Se ditt abonnemang: {billing_link}`,
    },
    billing_price_change: {
      subject: '{shop_name}: priset för {plan_name} ändras {moves_on}',
      body: `Från och med {moves_on} kostar {plan_name} för {shop_name} {new_price} per {interval} exkl. moms, i stället för {old_price}.

Det nya priset dras från din första betalning efter den dagen. Inget annat i ditt paket ändras.

Vill du byta paket eller avsluta innan dess gör du det under Abonnemang: {billing_link}`,
    },
  },
  phrases: {
    someAdmin: 'En administratör',
    reviewOpensOnConfirm:
      'Inget behöver göras: registreringar godkänns inte för hand, så företaget öppnar när ägaren bekräftar sin e-postadress. Det finns på skärmen Signups:',
    reviewByHand: 'Ingen på företaget kan logga in förrän du godkänner det:',
    noPhone: 'inget telefonnummer',
    usageNext: {
      80: 'När alla är använda visar chatten kontaktformuläret i stället för att svara, tills månaden är slut. Besökarna kan fortfarande nå dig den vägen.',
      100: 'Tills månaden är slut visar chatten kontaktformuläret i stället för att svara. Besökarnas meddelanden och förfrågningar sparas.',
    },
    buyMore: (link) =>
      `Vill du att chatten svarar på fler den här månaden kan du köpa extra meddelanden under Inställningar → Abonnemang: ${link}`,
    conversations: (count, n) =>
      `${n} ${count === 1 ? 'konversation' : 'konversationer'}`,
    answers: (count, n) => `${n} svar`,
    noLeads: 'Inga förfrågningar.',
    leads: (count, n) =>
      `${n} ${count === 1 ? 'förfrågan' : 'förfrågningar'} kom in`,
    booked: (count, n) =>
      `, ${n} ${count === 1 ? 'bokning' : 'bokningar'} bekräftade`,
    notAnswered: (count, n, link) =>
      `${n} ${count === 1 ? 'fråga' : 'frågor'} hade inget svar i dina uppgifter. Lägg till svaren så att chatten vet nästa gång: ${link}`,
    monthUsage: (month, messages, allowance) =>
      `Hittills i ${month}: ${messages} av ${allowance} meddelanden.`,
    priceListWhy: {
      read: 'Chatten kunde inte läsa din prislista från länken, så priserna har inte uppdaterats.',
      file: 'Din prislista har rader som chatten inte kan läsa (ett pris som inte är ett tal, en adress utan https), så ingenting av den har lagts in.',
      import:
        'Din prislista kunde inte läggas in (fler tjänster än ditt paket ger, eller samma tjänst två gånger), så ingenting av den har lagts in.',
    },
    priceListWouldRemove: (removing, existing) =>
      `Din prislista skulle ta bort ${removing} av chattens ${existing} tjänster. Det ser ut som en trasig fil, så ingenting har ändrats. Om tjänsterna verkligen är borta lägger du in listan under Chatt → Kunskap.`,
    endedWhy: {
      trial: (plan, shop) =>
        `Provperioden av ${plan} för ${shop} har slutat utan att något paket valdes.`,
      payment: (plan, shop) =>
        `Betalningen för ${plan} för ${shop} misslyckades igen efter de extra dagarna, så paketet har avslutats.`,
      cancelled: (plan, shop) =>
        `Paketet ${plan} för ${shop} sades upp och har nu avslutats.`,
    },
    dataKeptUntil: (day) =>
      `${BRAND_NAME} sparar ditt företags uppgifter till ${day}; sedan tas företaget och dess uppgifter bort.`,
    dataKept: `${BRAND_NAME} sparar ditt företags uppgifter.`,
    interval: { month: 'månad', year: 'år' },
    opensOnConfirm: (link) =>
      `Ditt företag öppnar, med sin gratis provperiod, så snart du bekräftar din e-postadress här: ${link}`,
    waitsForApproval: (link) =>
      `Vi tittar på varje nytt företag innan det öppnar och mejlar dig så snart ditt är godkänt.\n\nBekräfta under tiden din e-postadress här: ${link}`,
  },
};
