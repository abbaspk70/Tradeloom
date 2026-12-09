import { Module } from '@nestjs/common';
import { EmailOutboxModule } from '@app/shared';
import { TradeInController } from './trade-in.controller';
import { TradeInService } from './trade-in.service';
import { TradeInPriceService } from './trade-in-price.service';
import { TradeInPageService } from './trade-in-page.service';
import { TradeInDraftController } from './drafts/trade-in-draft.controller';
import { TradeInDraftService } from './drafts/trade-in-draft.service';
import { TradeInRequestController } from './requests/trade-in-request.controller';
import { TradeInRequestRetention } from './requests/trade-in-request-retention';
import { TradeInRequestService } from './requests/trade-in-request.service';

// Trade-in (docs/design/trade-in.md): base prices, questions and the offer per device.
// Reads entities and their attributes; never writes them. Requests (requests/): the
// store's sale baskets, received through the app proxy. Drafts (drafts/): price lists
// the content agent drafts, saved when an admin approves.
@Module({
  imports: [EmailOutboxModule],
  controllers: [
    TradeInController,
    TradeInRequestController,
    TradeInDraftController,
  ],
  providers: [
    TradeInService,
    TradeInPriceService,
    TradeInPageService,
    TradeInRequestService,
    TradeInRequestRetention,
    TradeInDraftService,
  ],
})
export class TradeInModule {}
