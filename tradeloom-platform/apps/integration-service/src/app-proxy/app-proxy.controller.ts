import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { AppProxyService } from './app-proxy.service';

@Controller()
export class AppProxyController {
  constructor(private readonly appProxy: AppProxyService) {}

  @MessagePattern(MESSAGE_PATTERNS.SHOPIFY_APP_PROXY_VERIFY)
  verify(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.SHOPIFY_APP_PROXY_VERIFY>,
  ) {
    return this.appProxy.verify(data);
  }
}
