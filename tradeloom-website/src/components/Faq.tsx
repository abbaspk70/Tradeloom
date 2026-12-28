/** Questions and answers as native disclosure elements: keyboard and screen readers work as is */
export function Faq({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <div className="divide-y divide-stone-200 rounded-3xl border border-stone-200 bg-white">
      {items.map((item) => (
        <details key={item.question} className="group px-6 py-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-stone-900">
            {item.question}
            <span aria-hidden="true" className="text-xl text-stone-400 transition group-open:rotate-45">
              +
            </span>
          </summary>
          <p className="mt-3 text-sm leading-relaxed text-stone-600">{item.answer}</p>
        </details>
      ))}
    </div>
  );
}
