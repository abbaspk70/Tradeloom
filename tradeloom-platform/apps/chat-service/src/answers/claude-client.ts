import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

/**
 * The Claude API (Messages). ANTHROPIC_API_KEY is required: the service refuses to start
 * without it (no code default). ANTHROPIC_BASE_URL, read by the SDK, points tests at a stub.
 */
@Injectable()
export class ClaudeClient {
  private readonly client: Anthropic;

  constructor(config: ConfigService) {
    this.client = new Anthropic({
      apiKey: config.getOrThrow<string>('ANTHROPIC_API_KEY'),
      // A visitor waits for the answer: fail fast and show the contact form
      timeout: 30_000,
      maxRetries: 2,
    });
  }

  create(
    params: Anthropic.MessageCreateParamsNonStreaming,
  ): Promise<Anthropic.Message> {
    return this.client.messages.create(params);
  }
}
