import { redirect } from 'next/navigation';

// Signups moved into the owner area (docs/design/billing.md § 1); older emails link here
export default function OldSignupsPage() {
  redirect('/owner/signups');
}
