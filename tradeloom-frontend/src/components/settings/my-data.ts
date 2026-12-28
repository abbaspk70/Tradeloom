import { SHOP_TIME_ZONE } from '@/lib/shop-time';

// The download's file name: the day it was made, on the shop's clock
export function myDataFileName(exportedAt: string): string {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: SHOP_TIME_ZONE }).format(new Date(exportedAt));
  return `tradeloom-my-data-${day}.json`;
}
