import type { BadgeTone } from '@/components/ui/badge';
import type { ChatLeadListItem, ChatLeadStatus, ShopLocation } from '@/types';

/** A lead's status as a badge's tone (ui-rules.md → 7): new waits for the shop, booked has a time */
export const LEAD_STATUS_TONES: Record<ChatLeadStatus, BadgeTone> = {
  new: 'attention',
  contacted: 'accent',
  booked: 'booking',
  closed: 'neutral',
};

// The old Conversations screen's colours, until it moves (dashboard-redesign.md step 4)

export const LEAD_STATUS_COLORS: Record<ChatLeadStatus, string> = {
  new: 'bg-amber-100 text-amber-800',
  contacted: 'bg-blue-100 text-blue-800',
  booked: 'bg-green-100 text-green-800',
  closed: 'bg-gray-100 text-gray-600',
};

// Why the bot showed the contact form (the hand_off tool's reasons, chat-service); the
// labels are the messages `leads.reason.<key>`
const REASONS = ['not_in_facts', 'visitor_asked', 'booking', 'other'] as const;
export type LeadReasonKey = (typeof REASONS)[number] | 'opened_form';

/** The hand-off reason's message key; null for a reason this screen does not know (shown as it is) */
export function leadReasonKey(reason: string | null): LeadReasonKey | null {
  if (reason === null) return 'opened_form';
  return (REASONS as readonly string[]).includes(reason) ? (reason as LeadReasonKey) : null;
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
