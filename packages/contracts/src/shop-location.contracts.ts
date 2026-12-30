import { z } from 'zod';
import { CONTRACT_MESSAGES } from './contract-messages.contracts';
import { SlugSchema } from './auth.contracts';
import { optionalNotNull } from './common.contracts';

// Monday first, as opening hours are written in Sweden
export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

const TimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, CONTRACT_MESSAGES.timeOfDay);

// One stretch of a day the location is open; "24:00" is not a time, so close at 23:59
export const OpeningPeriodSchema = z
  .strictObject({ opens: TimeSchema, closes: TimeSchema })
  .refine((period) => period.opens < period.closes, {
    message: CONTRACT_MESSAGES.periodCloses,
  });
export type OpeningPeriod = z.infer<typeof OpeningPeriodSchema>;

// Per weekday, the periods it is open; none (or a day left out) is closed
export const OpeningHoursSchema = z.strictObject(
  Object.fromEntries(
    WEEKDAYS.map((day) => [
      day,
      z.array(OpeningPeriodSchema).max(3).optional(),
    ]),
  ) as Record<Weekday, z.ZodOptional<z.ZodArray<typeof OpeningPeriodSchema>>>,
);
export type OpeningHours = z.infer<typeof OpeningHoursSchema>;

const ShopLocationFields = {
  name: z.string().trim().min(1).max(200),
  street: z.string().trim().min(1).max(200),
  district: z.string().trim().max(100).nullish(),
  postalCode: z.string().trim().min(1).max(20),
  city: z.string().trim().min(1).max(100),
  country: z.string().regex(/^[A-Z]{2}$/, CONTRACT_MESSAGES.countryCode),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  phone: z.string().trim().min(1).max(50).nullish(),
  email: z.email().max(200).nullish(),
  openingHours: OpeningHoursSchema,
  isActive: z.boolean(),
};

// POST /locations; the slug is made from the name when not given
export const CreateShopLocationSchema = z.strictObject({
  ...ShopLocationFields,
  slug: SlugSchema.max(100).optional(),
  country: optionalNotNull(ShopLocationFields.country),
  openingHours: optionalNotNull(OpeningHoursSchema),
  isActive: optionalNotNull(z.boolean()),
});
export type CreateShopLocationDto = z.infer<typeof CreateShopLocationSchema>;

// PUT /locations/:id: the fields sent change; null clears an optional one
export const UpdateShopLocationSchema = z.strictObject({
  name: optionalNotNull(ShopLocationFields.name),
  slug: optionalNotNull(SlugSchema.max(100)),
  street: optionalNotNull(ShopLocationFields.street),
  district: ShopLocationFields.district,
  postalCode: optionalNotNull(ShopLocationFields.postalCode),
  city: optionalNotNull(ShopLocationFields.city),
  country: optionalNotNull(ShopLocationFields.country),
  latitude: ShopLocationFields.latitude,
  longitude: ShopLocationFields.longitude,
  phone: ShopLocationFields.phone,
  email: ShopLocationFields.email,
  openingHours: optionalNotNull(OpeningHoursSchema),
  isActive: optionalNotNull(z.boolean()),
});
export type UpdateShopLocationDto = z.infer<typeof UpdateShopLocationSchema>;

export const ReorderShopLocationsSchema = z.strictObject({
  ids: z.array(z.uuidv4()).max(1000),
});
export type ReorderShopLocationsDto = z.infer<
  typeof ReorderShopLocationsSchema
>;
