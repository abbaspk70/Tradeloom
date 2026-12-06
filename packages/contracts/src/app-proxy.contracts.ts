import { z } from 'zod';

// Conventions: see auth.contracts.ts.

// Storefront requests through a Shopify app proxy (docs/design/trade-in.md, step 4).
// Shopify adds these parameters and signs them together with the storefront's own,
// so every parameter is kept (unknown keys too): the signature covers them all.
const ParamSchema = z.union([
  z.string().max(2000),
  z.array(z.string().max(2000)).max(50),
]);

export const AppProxyQuerySchema = z
  .object({
    shop: z.string().max(255),
    logged_in_customer_id: z.string().max(50).optional(),
    path_prefix: z.string().max(100).optional(),
    timestamp: z.string().max(20),
    signature: z.string().max(128),
  })
  .catchall(ParamSchema);
export type AppProxyQuery = z.infer<typeof AppProxyQuerySchema>;

/** What integration-service is asked to check (the TCP payload). */
export interface AppProxyRequest {
  query: AppProxyQuery;
}

/** The tenant a verified request belongs to. */
export interface AppProxyTenant {
  tenantId: string;
  shop: string;
}

// GET /trade-in/proxy: answers once the shop's app secret verifies the signature
export const AppProxyPingResponseSchema = z.object({ ok: z.literal(true) });
export type AppProxyPingResponse = z.infer<typeof AppProxyPingResponseSchema>;
