import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { AppProxyController } from './app-proxy.controller';
import { AppProxyService } from './app-proxy.service';

/** Storefront requests through a Shopify app proxy: whose they are, if Shopify signed them. */
@Module({
  imports: [ProvidersModule],
  controllers: [AppProxyController],
  providers: [AppProxyService],
})
export class AppProxyModule {}
