import { z } from 'zod';
import { EmailMessageRecordSchema } from './records.generated';

// Conventions: see auth.contracts.ts.

// The emails sent about a record (docs/design/emails.md): kind, status and time, for
// the record's window. The records that have emails:
export const EMAIL_REF_TYPES = ['trade_in_request'] as const;

// GET /emails?resourceType=&resourceId=
export const EmailListQuerySchema = z.object({
  resourceType: z.enum(EMAIL_REF_TYPES),
  resourceId: z.guid(),
});
export type EmailListQuery = z.infer<typeof EmailListQuerySchema>;

export const EmailMessageSchema = EmailMessageRecordSchema.pick({
  id: true,
  kind: true,
  status: true,
  error: true,
  sentAt: true,
  createdAt: true,
});
export type EmailMessage = z.infer<typeof EmailMessageSchema>;
export const EmailMessageListSchema = z.array(EmailMessageSchema);
