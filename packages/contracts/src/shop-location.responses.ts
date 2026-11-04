import { z } from 'zod';
import { OpeningHoursSchema } from './shop-location.contracts';
import { ShopLocationRecordSchema } from './records.generated';

export const ShopLocationSchema = ShopLocationRecordSchema.extend({
  openingHours: OpeningHoursSchema,
});
export type ShopLocation = z.infer<typeof ShopLocationSchema>;

export const ShopLocationListSchema = z.array(ShopLocationSchema);
