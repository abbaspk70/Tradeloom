import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { RenderedEmail } from './templates/text-format';

export interface OutgoingEmail extends RenderedEmail {
  /** The shop's name, shown as the sender */
  fromName: string;
  to: string;
  /** The shop's own address, so a reply reaches the shop */
  replyTo?: string;
}

/**
 * Sends through SMTP (Brevo's relay on the server, a mail catcher in tests), so
 * another provider is a configuration change. Every value is required: the service
 * refuses to start without them, as with every secret.
 */
@Injectable()
export class SmtpSender implements OnModuleDestroy {
  private readonly transport: Transporter;
  private readonly fromAddress: string;

  constructor(config: ConfigService) {
    const port = Number(config.getOrThrow<string>('SMTP_PORT'));
    this.transport = createTransport({
      host: config.getOrThrow<string>('SMTP_HOST'),
      port,
      // 465 is TLS from the start; 587 and others upgrade with STARTTLS
      secure: port === 465,
      auth: {
        user: config.getOrThrow<string>('SMTP_USER'),
        pass: config.getOrThrow<string>('SMTP_PASSWORD'),
      },
    });
    this.fromAddress = config.getOrThrow<string>('SMTP_FROM_ADDRESS');
  }

  /** Sends one email; returns the provider's message id */
  async deliver(email: OutgoingEmail): Promise<string> {
    const info = await this.transport.sendMail({
      from: { name: email.fromName, address: this.fromAddress },
      to: email.to,
      replyTo: email.replyTo,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });
    return info.messageId;
  }

  onModuleDestroy() {
    this.transport.close();
  }
}
