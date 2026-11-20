import type { PrismaService } from './prisma.service';

/**
 * Every image address a record of the tenant has: entities, pages, node group icons
 * and service type icons (`ui.icon`). What a sync may upload to a store and what the
 * cleanup of Cloudinary and Shopify Files keeps (docs/design/images.md, step 4).
 */
export async function imageAddressesInUse(
  prisma: PrismaService,
  tenantId: string,
): Promise<string[]> {
  const [entities, nodes, nodeGroups, templates] = await Promise.all([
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
      where: { tenantId },
      select: { ui: true },
    }),
  ]);
  const icon = (ui: unknown) =>
    ui && typeof ui === 'object' && 'icon' in ui && typeof ui.icon === 'string'
      ? ui.icon
      : null;
  return [
    ...entities.map((row) => row.image),
    ...nodes.map((row) => row.image),
    ...nodeGroups.map((row) => row.iconUrl),
    ...templates.map((row) => icon(row.ui)),
  ].filter((url): url is string => !!url);
}
