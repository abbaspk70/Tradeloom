import { DEFAULT_CURRENCY } from '@tradeloom/contracts';
import type { TradeInPageTexts } from '@tradeloom/contracts';
import { profileLocale } from '../utils/business';
import {
  entityChain,
  tradeInPageTexts,
  tradeInPlaceholderValues,
} from '../utils/trade-in';
import type { PrismaService } from './prisma.service';

/**
 * A device's trade-in page texts as the store gets them (docs/design/trade-in.md
 * step 5): its own texts, else the tenant's templates, placeholders filled with its
 * name, its chain's names and its highest base price in the shop's currency. The one
 * builder: the Trade-in screen's preview (entity-service) and the store's `trade_in`
 * entries (integration-service). Null when the entity is not the tenant's.
 */
export async function loadTradeInPageTexts(
  prisma: PrismaService,
  tenantId: string,
  entityId: string,
  maxPrice: number,
): Promise<TradeInPageTexts | null> {
  const [tree, templates, own, profile] = await Promise.all([
    // The tenant's tree, for the device's ancestors' names; never capped
    prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, parentId: true, name: true },
    }),
    prisma.tradeInSettings.findUnique({
      where: { tenantId },
      select: {
        descriptionTemplate: true,
        seoTitleTemplate: true,
        seoDescriptionTemplate: true,
        faq: true,
      },
    }),
    prisma.tradeInPageText.findUnique({
      where: { tenantId_entityId: { tenantId, entityId } },
      select: { description: true, seoTitle: true, seoDescription: true },
    }),
    prisma.businessProfile.findUnique({
      where: { tenantId },
      select: { locale: true, currency: true },
    }),
  ]);
  const byId = new Map(tree.map((entity) => [entity.id, entity]));
  if (!byId.has(entityId)) return null;
  const chain = entityChain(entityId, (id) => byId.get(id)?.parentId);
  const values = tradeInPlaceholderValues({
    chainNames: chain.map((id) => byId.get(id)?.name ?? ''),
    maxPrice,
    locale: profileLocale(profile),
    currency: profile?.currency ?? DEFAULT_CURRENCY,
  });
  return tradeInPageTexts({ templates, own }, values);
}
