import { z } from 'zod';
import { RetentionSettingsRecordSchema } from './records.generated';

/**
 * The operator's retention periods (docs/design/personal-data.md): how long a rejected
 * signup, an ended shop and a trade-in request's personal data are kept. Null: never.
 */

/** A saved change counts only after this long, so the screen shows what it will delete first */
export const RETENTION_CHANGE_DELAY_HOURS = 24;
/** The screen lists the shops whose deletion falls within this many days */
export const RETENTION_UPCOMING_DAYS = 30;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** `days` after `from` (a period of time, not a calendar day) */
export function afterDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * DAY_MS);
}

/**
 * `months` after `from` (negative: before), the same time of day; a day the month lacks
 * becomes its last (31 January + 1 month = 28 or 29 February)
 */
export function afterMonths(from: Date, months: number): Date {
  const at = new Date(from);
  const day = at.getUTCDate();
  at.setUTCDate(1);
  at.setUTCMonth(at.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0),
  ).getUTCDate();
  at.setUTCDate(Math.min(day, lastDay));
  return at;
}

/** When settings saved at `updatedAt` start to count */
export function retentionTakesEffectAt(updatedAt: Date): Date {
  return new Date(updatedAt.getTime() + RETENTION_CHANGE_DELAY_HOURS * HOUR_MS);
}

const days = z.number().int().min(1).max(365);
const months = z.number().int().min(1).max(120);

/** PUT /owner/retention-settings */
export const SaveRetentionSettingsSchema = z.strictObject({
  rejectedSignupDays: days.nullable(),
  endedShopMonths: months.nullable(),
  tradeInClosedMonths: months,
  tradeInOpenMonths: months.nullable(),
});
export type SaveRetentionSettingsDto = z.infer<
  typeof SaveRetentionSettingsSchema
>;

export const ShopDeletionReasonSchema = z.enum([
  'rejected_signup',
  'ended_shop',
]);
export type ShopDeletionReason = z.infer<typeof ShopDeletionReasonSchema>;

/** A shop the settings will delete, and when */
export const UpcomingShopDeletionSchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  reason: ShopDeletionReasonSchema,
  deletesAt: z.iso.datetime(),
});
export type UpcomingShopDeletion = z.infer<typeof UpcomingShopDeletionSchema>;

/** GET and PUT /owner/retention-settings */
export const RetentionSettingsSchema = RetentionSettingsRecordSchema.omit({
  id: true,
}).extend({
  // When the last saved change starts to count; null once it does
  takesEffectAt: z.iso.datetime().nullable(),
  // Shops deleted within RETENTION_UPCOMING_DAYS (or at the next run), soonest first
  upcoming: z.array(UpcomingShopDeletionSchema),
  upcomingTotal: z.number().int(),
});
export type RetentionSettings = z.infer<typeof RetentionSettingsSchema>;
