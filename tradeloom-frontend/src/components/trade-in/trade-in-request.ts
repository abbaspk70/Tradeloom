import { TRADE_IN_FINAL_PRICE_STATUSES, TRADE_IN_NOTIFY_STATUSES } from '@tradeloom/contracts';
import type {
  TradeInRequest,
  TradeInRequestStatus,
  TradeInReturnMethod,
  UpdateTradeInRequestData,
} from '@/types';

// Labels and form logic of the Requests tab (docs/design/trade-in.md step 4)

/** An amount in kronor in the reader's number format: "4 200 kr", "4,200 kr" */
export const formatKr = (amount: number, localeTag: string) => `${amount.toLocaleString(localeTag)} kr`;

/** The statuses in the order a request goes through them (labels: tradeIn.status) */
export const REQUEST_STATUSES: TradeInRequestStatus[] = [
  'received',
  'device_arrived',
  'checked',
  'final_price',
  'paid',
  'returned',
];

export const STATUS_COLORS: Record<TradeInRequestStatus, string> = {
  received: 'bg-blue-100 text-blue-800',
  device_arrived: 'bg-indigo-100 text-indigo-800',
  checked: 'bg-yellow-100 text-yellow-800',
  final_price: 'bg-orange-100 text-orange-800',
  paid: 'bg-green-100 text-green-800',
  returned: 'bg-gray-100 text-gray-700',
};

/** How a return goes back (labels: tradeIn.returnMethod) */
export const RETURN_METHODS: TradeInReturnMethod[] = ['post', 'pickup'];

/** Whether setting this status (from the saved one) can email the customer (emails 3–6) */
export const canNotify = (request: TradeInRequest, status: TradeInRequestStatus) =>
  status !== request.status && (TRADE_IN_NOTIFY_STATUSES as readonly string[]).includes(status);

/** The form's state: status, notes, how a return goes back, each device's final price as typed. */
export interface RequestForm {
  status: TradeInRequestStatus;
  note: string;
  customerNote: string;
  returnMethod: TradeInReturnMethod | null;
  // "Notify the customer": ticked by default, unticked to correct a status quietly
  notifyCustomer: boolean;
  finalPrices: Record<string, string>;
}

export function requestToForm(request: TradeInRequest): RequestForm {
  return {
    status: request.status,
    note: request.note ?? '',
    customerNote: request.customerNote ?? '',
    returnMethod: request.returnMethod,
    notifyCustomer: true,
    finalPrices: Object.fromEntries(
      request.devices.map((d) => [d.id, d.finalPrice === null ? '' : String(d.finalPrice)]),
    ),
  };
}

/** Why a form cannot be sent: a message key (tradeIn.requestForm) and the device it names */
export interface RequestFormProblem {
  problem: 'finalPriceNotNumber' | 'finalPriceMissing' | 'returnMethodMissing';
  device?: string;
}

/**
 * The update to send, or why it cannot be sent: only what changed, a final price as a
 * whole number of kronor (spaces allowed), an empty field clearing it.
 */
export function formToUpdate(
  request: TradeInRequest,
  form: RequestForm,
): UpdateTradeInRequestData | RequestFormProblem {
  const devices: { id: string; finalPrice: number | null }[] = [];
  for (const device of request.devices) {
    const typed = (form.finalPrices[device.id] ?? '').replace(/\s/g, '');
    const finalPrice = typed === '' ? null : Number(typed);
    if (finalPrice !== null && (!Number.isFinite(finalPrice) || finalPrice < 0)) {
      return { problem: 'finalPriceNotNumber', device: device.deviceName };
    }
    if (finalPrice !== device.finalPrice) devices.push({ id: device.id, finalPrice });
  }
  const notify = form.notifyCustomer && canNotify(request, form.status);
  if (notify && (TRADE_IN_FINAL_PRICE_STATUSES as readonly string[]).includes(form.status)) {
    const missing = request.devices.find((d) => (form.finalPrices[d.id] ?? '').trim() === '');
    if (missing) return { problem: 'finalPriceMissing', device: missing.deviceName };
  }
  if (notify && form.status === 'returned' && !form.returnMethod) {
    return { problem: 'returnMethodMissing' };
  }
  const note = form.note.trim() === '' ? null : form.note;
  const customerNote = form.customerNote.trim() === '' ? null : form.customerNote;
  return {
    ...(form.status !== request.status && { status: form.status }),
    ...(notify && { notifyCustomer: true }),
    ...(note !== request.note && { note }),
    ...(customerNote !== request.customerNote && { customerNote }),
    ...(form.returnMethod !== request.returnMethod && { returnMethod: form.returnMethod }),
    ...(devices.length > 0 && { devices }),
  };
}
