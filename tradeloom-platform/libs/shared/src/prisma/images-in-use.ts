import type { PrismaService } from './prisma.service';

/**
 * Every image address a record of the tenant has: entities, pages, node group icons,
 * service type icons and the chat widget's logo (ChatSettings.logoUrl, read only). What a sync may upload to a store and what the
 * cleanup of Cloudinary and Shopify Files keeps (docs/design/images.md, step 4).
 */
export async function imageAddressesInUse(
  prisma: PrismaService,
  tenantId: string,
): Promise<string[]> {
  const [entities, nodes, nodeGroups, templates, chat] = await Promise.all([
    prisma.entity.findMany({
      where: { tenantId, image: { not: null } },
      select: { image: true },
    }),
    prisma.node.findMany({
      where: { tenantId, image: { not: null } },
      select: { image: true },
    }),
    prisma.nodeGroup.findMany({
      where: { tenantId, iconUrl: { not: null } },
      select: { iconUrl: true },
    }),
    prisma.serviceTemplate.findMany({
      where: { tenantId, iconUrl: { not: null } },
      select: { iconUrl: true },
    }),
    prisma.chatSettings.findUnique({
      where: { tenantId },
      select: { logoUrl: true },
    }),
  ]);
  return [
    ...entities.map((row) => row.image),
    ...nodes.map((row) => row.image),
    ...nodeGroups.map((row) => row.iconUrl),
    ...templates.map((row) => row.iconUrl),
    chat?.logoUrl,
  ].filter((url): url is string => !!url);
}
