import { LEAD_STATUS_TONES } from '@/components/chat/chat-lead';
import { useLeadLabels } from '@/components/chat/use-lead-labels';
import { Badge } from '@/components/ui/badge';
import type { ChatLeadStatus } from '@/types';

/** A lead's status: its word on its tone, never colour alone */
export function LeadStatusBadge({ status }: { status: ChatLeadStatus }) {
  const labels = useLeadLabels();
  return <Badge tone={LEAD_STATUS_TONES[status]}>{labels.status(status)}</Badge>;
}
