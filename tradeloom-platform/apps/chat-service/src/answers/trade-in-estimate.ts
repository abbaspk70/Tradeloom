import { z } from 'zod';
import { LocaleSchema, formatMoney, tradeInOffer } from '@app/shared';
import type { TradeInEstimateData } from '../knowledge/facts';
import { replyIn } from './chat-prompt';

// The trade-in estimate tool (docs/design/chatbot.md step 5a): the visitor's size and
// answers against a device's trade-in fact, computed as the store's picker computes it
// (tradeInOffer). The model only passes on what the visitor said; the arithmetic is here.

/** A trade-in fact's data as stored; read defensively (it is JSON in the database) */
export const TradeInEstimateDataSchema: z.ZodType<TradeInEstimateData> =
  z.object({
    locale: LocaleSchema,
    currency: z.string(),
    roundingStep: z.number(),
    storageLabel: z.string().nullable(),
    prices: z.array(
      z.object({ storage: z.string().nullable(), price: z.number() }),
    ),
    questions: z.array(
      z.object({
        label: z.string(),
        multiple: z.boolean(),
        answers: z.array(z.object({ label: z.string(), percent: z.number() })),
      }),
    ),
  });

/** What the model passes: the device's size and the visitor's answers, as labelled in the fact */
export type TradeInEstimateInput = {
  // The visitor's language as the model names it ("English"); the reply names it back,
  // since the answer words passed are the shop's and pull the reply into its language
  language: string | null;
  storage: string | null;
  answers: { question: string; answer: string }[];
};

// Case, spacing and trailing punctuation do not matter; "128GB" is "128 GB"
const normal = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.?!:]+$/, '')
    .trim();
const compact = (text: string) => normal(text).replace(/ /g, '');

const options = (labels: string[]) => labels.join(' / ');

/**
 * The estimate as text for the model: the offer when the size and every question are
 * answered with labels the fact has, else what is still to ask (with the choices), so
 * the bot asks the visitor rather than guessing. Never more than the base price.
 */
export function tradeInEstimate(
  deviceName: string,
  data: TradeInEstimateData,
  input: TradeInEstimateInput,
): string {
  const format = (amount: number) =>
    formatMoney(amount, data.locale, data.currency);
  const toAsk: string[] = [];
  const unclear: string[] = [];

  const price =
    data.prices.length === 1
      ? data.prices[0]
      : data.prices.find(
          (p) =>
            p.storage !== null &&
            input.storage !== null &&
            compact(p.storage) === compact(input.storage),
        );
  if (!price) {
    const label = data.storageLabel ?? 'Size';
    if (input.storage) unclear.push(`${label} "${input.storage}"`);
    toAsk.push(
      `- ${label}: ${options(data.prices.map((p) => p.storage ?? '?'))}`,
    );
  }

  const known = new Set(data.questions.map((q) => normal(q.label)));
  for (const given of input.answers) {
    if (!known.has(normal(given.question))) {
      unclear.push(`the question "${given.question}"`);
    }
  }

  const percents: number[] = [];
  for (const question of data.questions) {
    const given = input.answers.filter(
      (a) => normal(a.question) === normal(question.label),
    );
    const chosen = given.map((a) =>
      question.answers.find(
        (option) => normal(option.label) === normal(a.answer),
      ),
    );
    const line = `- ${question.label}${question.multiple ? ' (one or more)' : ''}: ${options(question.answers.map((a) => a.label))}`;
    if (given.length === 0) {
      toAsk.push(line);
      continue;
    }
    if (chosen.some((answer) => !answer)) {
      given
        .filter((_, index) => !chosen[index])
        .forEach((a) => unclear.push(`"${a.answer}" for ${question.label}`));
      toAsk.push(line);
      continue;
    }
    const picked = [...new Set(chosen.filter((a) => a !== undefined))];
    if (!question.multiple && picked.length > 1) {
      unclear.push(`several answers for ${question.label}, which takes one`);
      toAsk.push(line);
      continue;
    }
    percents.push(picked.reduce((sum, a) => sum + a.percent, 0));
  }

  const reply = replyIn(input.language);
  if (!price || toAsk.length > 0) {
    return [
      "No estimate yet. Ask the visitor these (one or two at a time, with the choices), translated into the visitor's language; then call trade_in_estimate again with every answer in the words below:",
      ...toAsk,
      ...(unclear.length > 0
        ? [`Not one of the choices: ${unclear.join('; ')}.`]
        : []),
      reply,
    ].join('\n');
  }

  const offer = tradeInOffer(price.price, percents, data.roundingStep);
  const deducted = percents.reduce((sum, percent) => sum + percent, 0);
  const what = [deviceName, data.prices.length > 1 ? price.storage : null]
    .filter(Boolean)
    .join(' ');
  return [
    `Estimate for ${what}: ${format(offer)} (up to ${format(price.price)} for one without faults; the answers take off ${deducted} %).`,
    'This is a preliminary offer: the final price is set when the shop has checked the device. Give the trade-in page if the fact has one; the sale is made there, never in this chat.',
    reply,
  ].join('\n');
}
