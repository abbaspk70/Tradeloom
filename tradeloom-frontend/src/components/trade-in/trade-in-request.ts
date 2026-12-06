import type {
  TradeInPayoutMethod,
  TradeInRequest,
  TradeInRequestStatus,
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

/** The form's state: status, note and each device's final price as typed. */
export interface RequestForm {
  status: TradeInRequestStatus;
  note: string;
  finalPrices: Record<string, string>;
}

export function requestToForm(request: TradeInRequest): RequestForm {
  return {
    status: request.status,
    note: request.note ?? '',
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
  const note = form.note.trim() === '' ? null : form.note;
  return {
    ...(form.status !== request.status && { status: form.status }),
    ...(note !== request.note && { note }),
    ...(devices.length > 0 && { devices }),
  };
}
