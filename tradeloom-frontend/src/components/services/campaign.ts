import type { Service } from '@/types';

// <input type="datetime-local"> works in local time without a zone; the API in ISO 8601

export function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function fromDateTimeLocal(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

export type CampaignStatus = 'running' | 'scheduled' | 'ended';

/** Where a service's campaign stands (null without one); the server decides the price it sends. */
export function campaignStatus(
  service: Pick<Service, 'campaignPrice' | 'campaignStartsAt' | 'campaignEndsAt'>,
  now: Date = new Date(),
): CampaignStatus | null {
  if (service.campaignPrice == null) return null;
  if (service.campaignStartsAt && new Date(service.campaignStartsAt) > now) return 'scheduled';
  if (service.campaignEndsAt && new Date(service.campaignEndsAt) <= now) return 'ended';
  return 'running';
}
