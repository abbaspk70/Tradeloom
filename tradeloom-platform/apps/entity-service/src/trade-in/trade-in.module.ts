import { Module } from '@nestjs/common';
import { TradeInController } from './trade-in.controller';
import { TradeInService } from './trade-in.service';
import { TradeInPriceService } from './trade-in-price.service';

// Trade-in (docs/design/trade-in.md): base prices, questions and the offer per device.
// Reads entities and their attributes; never writes them.
@Module({
  controllers: [TradeInController],
  providers: [TradeInService, TradeInPriceService],
})
export class TradeInModule {}
