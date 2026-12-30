// An example conversation as the widget shows it, for the page until our own chat is on it
// (NEXT_PUBLIC_CHAT_KEY). The prices are made up and the card says it is an example.

export type ExampleMessage = { from: 'visitor' | 'bot'; text: string };

const MESSAGES: ExampleMessage[] = [
  { from: 'visitor', text: 'Vad kostar det att byta skärm på en iPhone 13?' },
  { from: 'bot', text: 'Ett skärmbyte på iPhone 13 kostar 1\u00a0995 kr och tar ungefär en timme. Vill du boka en tid?' },
  { from: 'visitor', text: 'Har ni öppet på lördag?' },
  { from: 'bot', text: 'Ja, på lördag har vi öppet 10–16. Lämna ditt nummer så ringer vi och bokar en tid som passar dig.' },
];

export function ExampleChat({
  messages = MESSAGES,
  caption = 'Exempel: chatten svarar med dina egna priser och öppettider.',
}: {
  messages?: ExampleMessage[];
  caption?: string;
}) {
  return (
    <figure className="w-full max-w-sm overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-xl shadow-stone-300/40">
      <div className="flex items-center gap-3 bg-teal-700 px-5 py-4 text-white">
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-emerald-300" />
        <div>
          <p className="text-sm font-semibold">Verkstadens assistent</p>
          <p className="text-xs text-teal-100">Svarar direkt, dygnet runt</p>
        </div>
      </div>
      <ol className="space-y-3 px-5 py-5 text-sm" aria-label="Exempel på en konversation">
        {messages.map((message) => (
          <li
            key={message.text}
            className={
              message.from === 'visitor'
                ? 'ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-teal-700 px-4 py-2.5 text-white'
                : 'max-w-[85%] rounded-2xl rounded-bl-md bg-stone-100 px-4 py-2.5 text-stone-800'
            }
          >
            <span className="sr-only">{message.from === 'visitor' ? 'Kunden: ' : 'Chatten: '}</span>
            {message.text}
          </li>
        ))}
      </ol>
      <figcaption className="border-t border-stone-100 px-5 py-3 text-xs text-stone-500">
        {caption}
      </figcaption>
    </figure>
  );
}
