import { apiError } from '@app/shared';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import type { PaymentsMode } from '@app/shared';

/**
 * Tradeloom's Stripe account (docs/design/billing.md § 6). Payments are off until
 * STRIPE_SECRET_KEY is set (the server has none before the company exists): billing-service
 * starts, the screens say payments are not open, and every Stripe action is a 503. With a
 * key, STRIPE_WEBHOOK_SECRET and APP_URL are required (no code defaults). Test-mode keys
 * (`sk_test_`, `rk_test_`) on the throwaway stack and locally, live ones only on the server.
 * STRIPE_API_URL points tests at a stub of the API, never set on the server.
 */
@Injectable()
export class StripeAccount {
  readonly mode: PaymentsMode;
  readonly webhookSecret: string | null;
  /** The app's address, where Checkout and the portal send the admin back */
  private readonly appUrl: string | null;
  private readonly client: Stripe | null;

  constructor(config: ConfigService) {
    const key = config.get<string>('STRIPE_SECRET_KEY')?.trim() || null;
    if (!key) {
      this.mode = 'off';
      this.webhookSecret = null;
      this.appUrl = null;
      this.client = null;
      new Logger(StripeAccount.name).warn({
        event: 'payments_off',
        reason: 'STRIPE_SECRET_KEY is not set',
      });
      return;
    }
    this.mode = /^(sk|rk)_live_/.test(key) ? 'live' : 'test';
    this.webhookSecret = config.getOrThrow<string>('STRIPE_WEBHOOK_SECRET');
    this.appUrl = config.getOrThrow<string>('APP_URL').replace(/\/+$/, '');
    this.client = new Stripe(key, {
      maxNetworkRetries: 2,
      timeout: 20_000,
      ...stubAddress(config.get<string>('STRIPE_API_URL')),
    });
  }

  /** An address in the app for Stripe to send the admin back to; a 503 while payments are off */
  appLink(path: string): string {
    if (!this.appUrl) {
      throw new ServiceUnavailableException(apiError('paymentsNotOpen'));
    }
    return `${this.appUrl}${path}`;
  }

  /** The Stripe API; a 503 while payments are off */
  get api(): Stripe {
    if (!this.client) {
      throw new ServiceUnavailableException(apiError('paymentsNotOpen'));
    }
    return this.client;
  }
}

function stubAddress(value: string | undefined) {
  if (!value) return {};
  const url = new URL(value);
  return {
    host: url.hostname,
    port: url.port || (url.protocol === 'https:' ? 443 : 80),
    protocol:
      url.protocol === 'https:' ? ('https' as const) : ('http' as const),
  };
}
