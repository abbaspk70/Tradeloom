import type { ChatLeadListItem, ChatLeadStatus, ShopLocation } from '@/types';

export const LEAD_STATUS_LABELS: Record<ChatLeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  booked: 'Booked',
  closed: 'Closed',
};

export const LEAD_STATUS_COLORS: Record<ChatLeadStatus, string> = {
  new: 'bg-amber-100 text-amber-800',
  contacted: 'bg-blue-100 text-blue-800',
  booked: 'bg-green-100 text-green-800',
  closed: 'bg-gray-100 text-gray-600',
};

// Why the bot showed the contact form (the hand_off tool's reasons, chat-service)
const REASON_LABELS: Record<string, string> = {
  not_in_facts: 'The bot did not know',
  visitor_asked: 'The visitor asked for a person',
  booking: 'Booking request',
  other: 'Other',
};

/** The hand-off reason as the shop reads it; the visitor opened the form without one */
export function leadReason(reason: string | null): string {
  if (reason === null) return 'The visitor opened the form';
  return REASON_LABELS[reason] ?? reason;
}

/** Links to answer the visitor with: email first, then phone (spaces and dashes dropped) */
export function leadContactLinks(lead: Pick<ChatLeadListItem, 'email' | 'phone'>): { label: string; href: string }[] {
  const links: { label: string; href: string }[] = [];
  if (lead.email) links.push({ label: lead.email, href: `mailto:${lead.email}` });
  if (lead.phone) links.push({ label: lead.phone, href: `tel:${lead.phone.replace(/[^+0-9]/g, '')}` });
  return links;
}

/** A lead's location by name; null without one, or when it is no longer among the shop's */
export function locationName(locations: Pick<ShopLocation, 'id' | 'name'>[], id: string | null): string | null {
  if (id === null) return null;
  return locations.find((location) => location.id === id)?.name ?? null;
}

// Sent when a lead's status changes, so the sidebar counts the new ones again at once
export const LEADS_CHANGED_EVENT = 'tradeloom:chat-leads-changed';
