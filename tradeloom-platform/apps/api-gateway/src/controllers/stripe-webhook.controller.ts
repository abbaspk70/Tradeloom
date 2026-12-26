import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Inject,
  Post,
  Req,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import type { Request } from 'express';
import { MESSAGE_PATTERNS, SERVICES, sendMessage } from '@app/shared';
import { Public } from '../decorators/public.decorator';

/** The route whose body main.ts keeps raw: the signature covers the exact bytes */
export const STRIPE_WEBHOOK_ROUTE = '/api/billing/stripe/webhook';

/**
 * Stripe's webhooks (docs/design/billing.md § 6): public, no tenant; billing-service checks
 * the Stripe-Signature against STRIPE_WEBHOOK_SECRET and finds the shop itself. A 4xx/5xx
 * makes Stripe retry.
 */
@Controller('billing/stripe')
export class StripeWebhookController {
  constructor(
    @Inject(SERVICES.BILLING) private readonly billingClient: ClientProxy,
  ) {}

  @Post('webhook')
  @Public()
  @HttpCode(200)
  async webhook(
    @Req() request: Request,
    @Headers('stripe-signature') signature: string | undefined,
  ) {
    const body: unknown = request.body;
    if (!signature || !Buffer.isBuffer(body)) {
      throw new BadRequestException('A signed Stripe event is expected');
    }
    return sendMessage(
      this.billingClient,
      MESSAGE_PATTERNS.BILLING_STRIPE_WEBHOOK,
      { payload: body.toString('utf8'), signature },
    );
  }
}
