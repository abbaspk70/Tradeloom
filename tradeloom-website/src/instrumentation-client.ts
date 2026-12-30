import { z } from 'zod';

// Runs in the browser before the site's code (Next.js instrumentation-client), as in the
// dashboard. Zod would first probe `new Function` to compile faster parsers; the pages' policy
// forbids eval (src/lib/content-security-policy.ts), so the probe only fails and is reported as
// a CSP violation. Without it Zod parses as it already does under that policy.
z.config({ jitless: true });
