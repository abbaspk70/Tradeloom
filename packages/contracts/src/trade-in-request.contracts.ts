import { z } from 'zod';
import { EmailSchema } from './auth.contracts';
import { PageQuerySchema, paginatedResponse } from './common.contracts';
import {
  TradeInPayoutMethodValues,
  TradeInRequestStatusValues,
  TradeInReturnMethodValues,
} from './records.generated';

// Conventions: see auth.contracts.ts.

// A customer's sale basket (docs/design/trade-in.md step 4): sent from the store
// through the app proxy, handled on the Trade-ins screen.

export const TRADE_IN_REQUEST_DEVICES_MAX = 10;
/** Personal data is erased this many months after a request is paid or returned. */
export const TRADE_IN_REQUEST_RETENTION_MONTHS = 3;
/** Statuses that close a request (and start the retention period). */
export const TRADE_IN_CLOSED_STATUSES = ['paid', 'returned'] as const;
/**
 * Statuses that email the customer when the shop sets them with "Notify the customer"
 * (docs/design/emails.md, emails 3–6), each at most once per request. `checked` is the
 * shop's own step.
 */
export const TRADE_IN_NOTIFY_STATUSES = [
  'device_arrived',
  'final_price',
  'paid',
  'returned',
] as const;
/** Statuses whose email states the final price: every device needs one first */
export const TRADE_IN_FINAL_PRICE_STATUSES = ['final_price', 'paid'] as const;

export const TradeInRequestStatusSchema = z.enum(TradeInRequestStatusValues);
export type TradeInRequestStatus = z.infer<typeof TradeInRequestStatusSchema>;
export const TradeInPayoutMethodSchema = z.enum(TradeInPayoutMethodValues);
export type TradeInPayoutMethod = z.infer<typeof TradeInPayoutMethodSchema>;
export const TradeInReturnMethodSchema = z.enum(TradeInReturnMethodValues);
export type TradeInReturnMethod = z.infer<typeof TradeInReturnMethodSchema>;
export const TRADE_IN_CUSTOMER_NOTE_MAX_LENGTH = 2000;

const Text = (max: number) => z.string().trim().min(1).max(max);
const KeySchema = z.string().trim().min(1).max(100);

// ==================== From the store ====================

export const TradeInRequestDeviceInputSchema = z.strictObject({
  // The device's slug: the trade_in entry's handle
  device: Text(200),
  // The chosen price's attributeValueId from the entry's data; null for a device with one price
  storage: z.uuid().nullable(),
  // Asked attributes (e.g. colour): attribute key → value
  attributes: z.record(KeySchema, KeySchema).default({}),
  // Question key → answer key, or a list of keys for a question with several answers
  answers: z.record(
    KeySchema,
    z.union([KeySchema, z.array(KeySchema).min(1).max(50)]),
  ),
});
export type TradeInRequestDeviceInput = z.infer<
  typeof TradeInRequestDeviceInputSchema
>;

export const TradeInPayoutInputSchema = z.discriminatedUnion('method', [
  z.strictObject({
    method: z.literal('swish'),
    swishNumber: z
      .string()
      .trim()
      .regex(/^\+?[0-9 -]{8,20}$/, 'A Swish number has 8 to 15 digits'),
  }),
  z.strictObject({
    method: z.literal('bank_transfer'),
    clearingNumber: z
      .string()
      .trim()
      .regex(/^[0-9]{4}(-?[0-9])?$/, 'A clearing number has 4 or 5 digits'),
    accountNumber: z
      .string()
      .trim()
      .regex(/^[0-9 -]{5,20}$/, 'An account number has 5 to 15 digits'),
  }),
  z.strictObject({ method: z.literal('store_credit') }),
]);
export type TradeInPayoutInput = z.infer<typeof TradeInPayoutInputSchema>;

export const CreateTradeInRequestSchema = z.strictObject({
  customer: z.strictObject({
    name: Text(200),
    email: EmailSchema,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 -]{6,20}$/, 'Enter a phone number'),
    // Where the prepaid shipping label is made out from
    street: Text(200),
    postalCode: z
      .string()
      .trim()
      .regex(/^[0-9 ]{3,10}$/, 'Enter a postal code'),
    city: Text(100),
  }),
  payout: TradeInPayoutInputSchema,
  devices: z
    .array(TradeInRequestDeviceInputSchema)
    .min(1)
    .max(TRADE_IN_REQUEST_DEVICES_MAX),
  acceptedTerms: z.literal(true, 'Accept the terms to send the request'),
});
export type CreateTradeInRequestDto = z.infer<
  typeof CreateTradeInRequestSchema
>;

/** The store's answer: the reference and the offers as recalculated. */
export const TradeInRequestReceiptSchema = z.object({
  number: z.number().int(),
  offerTotal: z.number(),
  devices: z.array(
    z.object({
      deviceName: z.string(),
      storage: z.string().nullable(),
      offer: z.number(),
    }),
  ),
});
export type TradeInRequestReceipt = z.infer<typeof TradeInRequestReceiptSchema>;

// ==================== The Trade-ins screen ====================

export const TradeInRequestQuerySchema = PageQuerySchema.extend({
  status: TradeInRequestStatusSchema.optional(),
  // Number, name, email or phone
  search: z.string().trim().max(200).optional(),
});
export type TradeInRequestQuery = z.infer<typeof TradeInRequestQuerySchema>;

export const UpdateTradeInRequestSchema = z.strictObject({
  status: TradeInRequestStatusSchema.optional(),
  note: z.string().max(5000).nullish(),
  // Shown to the customer in the lower final price email; null clears it
  customerNote: z.string().max(TRADE_IN_CUSTOMER_NOTE_MAX_LENGTH).nullish(),
  // How the devices go back (status returned); picks the returned email's version
  returnMethod: TradeInReturnMethodSchema.nullish(),
  // Email the customer about the new status (TRADE_IN_NOTIFY_STATUSES), once per status
  notifyCustomer: z.boolean().optional(),
  // Each device's final price after the check; null clears it
  devices: z
    .array(
      z.strictObject({
        id: z.uuid(),
        finalPrice: z.number().min(0).max(10_000_000).nullable(),
      }),
    )
    .max(TRADE_IN_REQUEST_DEVICES_MAX)
    .optional(),
});
export type UpdateTradeInRequestDto = z.infer<
  typeof UpdateTradeInRequestSchema
>;

export const TradeInRequestListItemSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  status: TradeInRequestStatusSchema,
  customerName: z.string().nullable(),
  email: z.string().nullable(),
  payoutMethod: TradeInPayoutMethodSchema,
  deviceCount: z.number().int(),
  offerTotal: z.number(),
  // The sum of the final prices once every device has one
  finalTotal: z.number().nullable(),
  createdAt: z.iso.datetime(),
  erasedAt: z.iso.datetime().nullable(),
});
export type TradeInRequestListItem = z.infer<
  typeof TradeInRequestListItemSchema
>;
export const TradeInRequestPageSchema = paginatedResponse(
  TradeInRequestListItemSchema,
);

export const TradeInRequestDeviceResponseSchema = z.object({
  id: z.string(),
  entityId: z.string(),
  deviceName: z.string(),
  storage: z.string().nullable(),
  attributes: z.array(z.object({ label: z.string(), value: z.string() })),
  answers: z.array(
    z.object({
      question: z.string(),
      answers: z.array(z.string()),
      percent: z.number(),
    }),
  ),
  basePrice: z.number(),
  offer: z.number(),
  finalPrice: z.number().nullable(),
});
export type TradeInRequestDeviceResponse = z.infer<
  typeof TradeInRequestDeviceResponseSchema
>;

export const TradeInRequestResponseSchema = TradeInRequestListItemSchema.extend(
  {
    phone: z.string().nullable(),
    street: z.string().nullable(),
    postalCode: z.string().nullable(),
    city: z.string().nullable(),
    shopifyCustomerId: z.string().nullable(),
    // Decrypted for the shop to pay; null for store credit and after erasure
    payout: z
      .object({
        swishNumber: z.string().optional(),
        clearingNumber: z.string().optional(),
        accountNumber: z.string().optional(),
      })
      .nullable(),
    note: z.string().nullable(),
    customerNote: z.string().nullable(),
    returnMethod: TradeInReturnMethodSchema.nullable(),
    closedAt: z.iso.datetime().nullable(),
    // When the personal data will be erased (closed requests only)
    erasesAt: z.iso.datetime().nullable(),
    updatedAt: z.iso.datetime(),
    devices: z.array(TradeInRequestDeviceResponseSchema),
  },
);
export type TradeInRequestResponse = z.infer<
  typeof TradeInRequestResponseSchema
>;
