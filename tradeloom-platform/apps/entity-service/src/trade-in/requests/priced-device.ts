import { tradeInOffer } from '@app/shared';
import type { TradeInDevice, TradeInRequestDeviceInput } from '@app/shared';

/** One device of a basket as Tradeloom prices it now, with the labels the customer saw. */
export interface PricedDevice {
  storage: string | null;
  attributes: { label: string; value: string }[];
  answers: { question: string; answers: string[]; percent: number }[];
  basePrice: number;
  offer: number;
}

/**
 * The customer's choices checked against the device's current trade-in data, and the
 * offer recalculated from it (the browser's own figure counts for nothing). Returns
 * why it cannot be priced instead: an unknown size, value or answer, a question left
 * unanswered, several answers to a one-answer question.
 */
export function priceDevice(
  deviceName: string,
  device: TradeInDevice,
  input: TradeInRequestDeviceInput,
): PricedDevice | string {
  const price = device.prices.find((p) => p.attributeValueId === input.storage);
  if (!price) {
    return `${deviceName}: choose one of its ${device.storageLabel ?? 'sizes'}`;
  }

  const attributes: PricedDevice['attributes'] = [];
  for (const attribute of device.attributes) {
    const chosen = input.attributes[attribute.key];
    const value = attribute.values.find((v) => v.value === chosen);
    if (!value) {
      return `${deviceName}: choose its ${attribute.label}`;
    }
    attributes.push({ label: attribute.label, value: value.label });
  }

  const askedKeys = new Set(device.questions.map((q) => q.key));
  const unknownQuestion = Object.keys(input.answers).find(
    (key) => !askedKeys.has(key),
  );
  if (unknownQuestion) {
    return `${deviceName}: "${unknownQuestion}" is not asked for this device`;
  }

  const answers: PricedDevice['answers'] = [];
  const percents: number[] = [];
  for (const question of device.questions) {
    const given = input.answers[question.key];
    const keys = given === undefined ? [] : [given].flat();
    if (keys.length === 0) {
      return `${deviceName}: answer "${question.label}"`;
    }
    if (!question.multiple && keys.length > 1) {
      return `${deviceName}: "${question.label}" takes one answer`;
    }
    const chosen = [...new Set(keys)].map((key) =>
      question.answers.find((a) => a.key === key),
    );
    if (chosen.some((answer) => !answer)) {
      return `${deviceName}: an answer to "${question.label}" is not offered`;
    }
    const picked = chosen.filter((a) => a !== undefined);
    const percent = picked.reduce((sum, a) => sum + a.percent, 0);
    percents.push(percent);
    answers.push({
      question: question.label,
      answers: picked.map((a) => a.label),
      percent,
    });
  }

  return {
    storage: price.storage,
    attributes,
    answers,
    basePrice: price.price,
    offer: tradeInOffer(price.price, percents, device.roundingStep),
  };
}
