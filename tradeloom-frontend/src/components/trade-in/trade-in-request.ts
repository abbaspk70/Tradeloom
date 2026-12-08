import { TRADE_IN_FINAL_PRICE_STATUSES, TRADE_IN_NOTIFY_STATUSES } from '@tradeloom/contracts';
import type {
  TradeInPayoutMethod,
  TradeInRequest,
  TradeInRequestStatus,
  TradeInReturnMethod,
  UpdateTradeInRequestData,
} from '@/types';

// Labels and form logic of the Requests tab (docs/design/trade-in.md step 4)

export const formatKr = (amount: number) => `${amount.toLocaleString('sv-SE')} kr`;

export const STATUS_LABELS: Record<TradeInRequestStatus, string> = {
  received: 'Received',
  device_arrived: 'Device arrived',
  checked: 'Checked',
  final_price: 'Final price sent',
  paid: 'Paid',
  returned: 'Returned',
};

export const STATUS_COLORS: Record<TradeInRequestStatus, string> = {
  received: 'bg-blue-100 text-blue-800',
  device_arrived: 'bg-indigo-100 text-indigo-800',
  checked: 'bg-yellow-100 text-yellow-800',
  final_price: 'bg-orange-100 text-orange-800',
  paid: 'bg-green-100 text-green-800',
  returned: 'bg-gray-100 text-gray-700',
};

export const PAYOUT_LABELS: Record<TradeInPayoutMethod, string> = {
  swish: 'Swish',
  bank_transfer: 'Bank transfer',
  store_credit: 'Store credit',
};

export const RETURN_METHOD_LABELS: Record<TradeInReturnMethod, string> = {
  post: 'By post, with the customer’s return label',
  pickup: 'Collected in the shop',
};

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

/**
 * The update to send, or why it cannot be sent: only what changed, a final price as a
 * whole number of kronor (spaces allowed), an empty field clearing it.
 */
export function formToUpdate(
  request: TradeInRequest,
  form: RequestForm,
): UpdateTradeInRequestData | string {
  const devices: { id: string; finalPrice: number | null }[] = [];
  for (const device of request.devices) {
    const typed = (form.finalPrices[device.id] ?? '').replace(/\s/g, '');
    const finalPrice = typed === '' ? null : Number(typed);
    if (finalPrice !== null && (!Number.isFinite(finalPrice) || finalPrice < 0)) {
      return `${device.deviceName}: the final price is a number of kronor`;
    }
    if (finalPrice !== device.finalPrice) devices.push({ id: device.id, finalPrice });
  }
  const notify = form.notifyCustomer && canNotify(request, form.status);
  if (notify && (TRADE_IN_FINAL_PRICE_STATUSES as readonly string[]).includes(form.status)) {
    const missing = request.devices.find((d) => (form.finalPrices[d.id] ?? '').trim() === '');
    if (missing) return `${missing.deviceName}: enter the final price before notifying the customer`;
  }
  if (notify && form.status === 'returned' && !form.returnMethod) {
    return 'Choose how the device goes back before notifying the customer';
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
