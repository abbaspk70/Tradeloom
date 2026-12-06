import { Module } from '@nestjs/common';
import { TradeInController } from './trade-in.controller';
import { TradeInService } from './trade-in.service';
import { TradeInPriceService } from './trade-in-price.service';
import { TradeInRequestController } from './requests/trade-in-request.controller';
import { TradeInRequestRetention } from './requests/trade-in-request-retention';
import { TradeInRequestService } from './requests/trade-in-request.service';

// Trade-in (docs/design/trade-in.md): base prices, questions and the offer per device.
// Reads entities and their attributes; never writes them. Requests (requests/): the
// store's sale baskets, received through the app proxy.
@Module({
  controllers: [TradeInController, TradeInRequestController],
  providers: [
    TradeInService,
    TradeInPriceService,
    TradeInRequestService,
    TradeInRequestRetention,
  ],
})
export class TradeInModule {}
