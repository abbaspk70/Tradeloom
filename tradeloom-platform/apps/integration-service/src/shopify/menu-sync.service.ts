import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, SyncStatus } from '@prisma/client';
import { PrismaService } from '@app/shared';
import {
  ShopifyApiService,
  ShopifyMenuItemInput,
  ShopifyMenuResult,
} from '../providers/shopify/shopify-api.service';
import { SyncResourceService } from '../sync-resources/sync-resource.service';
import type {
  MenuPreviewItem,
  MenuSyncPreview,
  MenuSyncResult,
} from '@app/shared';
import { ActiveShopifyConnection } from './active-shopify-connection';
import { countMenuItems, diffMenus } from './menu-diff';

interface NodeForMenu {
  id: string;
  name: string;
  slug: string;
  title: string | null;
  shortDescription: string | null;
  seoTitle: string | null;
  imageAltText: string | null;
  position: number;
  isActive: boolean;
  isMenuItem: boolean;
  parentId: string | null;
  entity: { name: string; slug: string } | null;
  nodeType: { key: string; label: string } | null;
  nodeGroup: { name: string } | null;
  parent: { name: string; slug: string } | null;
}

interface MenuTreeNode extends NodeForMenu {
  children: MenuTreeNode[];
}

// What a menu item opens in Shopify
interface MenuLink {
  type: 'METAOBJECT' | 'COLLECTION';
  resourceId: string;
}

/** A menu page left out of the menu, with why in the list it is in */
interface LeftOut {
  nodeId: string;
  name: string;
}

/** The menu a sync would save, built from the tenant's menu pages */
interface BuiltMenu {
  items: ShopifyMenuItemInput[];
  /** Menu pages with no Shopify object yet */
  skipped: LeftOut[];
  /** Menu pages deeper than Shopify's three levels */
  tooDeep: LeftOut[];
}

// Records whose Shopify object is gone or going
const UNLINKABLE_STATUSES: SyncStatus[] = [
  'deleted',
  'unsyncing',
  'delete_failed',
];

/**
 * Valid dot-notation field paths that can be used as the menu item title.
 * All resolve to a single string scalar from the node or its linked tables.
 */
export const MENU_TITLE_FIELDS = [
  'name',
  'slug',
  'title',
  'shortDescription',
  'seoTitle',
  'imageAltText',
  'entity.name',
  'entity.slug',
  'nodeType.key',
  'nodeType.label',
  'nodeGroup.name',
  'parent.name',
  'parent.slug',
] as const;

export type MenuTitleField = (typeof MENU_TITLE_FIELDS)[number];

/**
 * MenuSyncService
 *
 * Builds Shopify navigation menus from nodes marked with isMenuItem: true.
 * Looks up existing Shopify GIDs from SyncResource and creates/updates menus.
 */
@Injectable()
export class MenuSyncService {
  private readonly logger = new Logger(MenuSyncService.name);

  constructor(
    private readonly connection: ActiveShopifyConnection,
    private readonly prisma: PrismaService,
    private readonly shopifyApiService: ShopifyApiService,
    private readonly syncResourceService: SyncResourceService,
  ) {}

  /**
   * Get an existing Shopify menu by handle, including its items.
   */
  async getMenu(
    tenantId: string,
    menuHandle: string,
  ): Promise<ShopifyMenuResult | null> {
    const credentials = await this.connection.credentials(tenantId);
    return this.shopifyApiService.findMenuByHandle(credentials, menuHandle);
  }

  /**
   * What `syncMenu` with the same arguments would change in the store's menu, without
   * writing anything. The sync replaces the whole menu, so items the store has that
   * Tradeloom did not make are listed as removed.
   */
  async previewMenu(
    tenantId: string,
    menuHandle: string,
    nodeGroupId?: string,
    titleField: string = 'name',
  ): Promise<MenuSyncPreview> {
    const credentials = await this.connection.credentials(tenantId);
    const [menu, existing] = await Promise.all([
      this.buildMenu(tenantId, nodeGroupId, titleField),
      this.shopifyApiService.findMenuByHandle(credentials, menuHandle),
    ]);
    const current = existing?.items ?? [];
    return {
      menuExists: existing !== null,
      currentCount: countMenuItems(current),
      newCount: countMenuItems(menu.items),
      items: menu.items.map(toPreviewItem),
      ...diffMenus(current, menu.items),
      skipped: menu.skipped,
      tooDeep: menu.tooDeep,
    };
  }

  /**
   * Sync a Shopify navigation menu from nodes.
   */
  async syncMenu(
    tenantId: string,
    menuHandle: string,
    menuTitle: string,
    nodeGroupId?: string,
    titleField: string = 'name',
  ): Promise<MenuSyncResult> {
    const credentials = await this.connection.credentials(tenantId);
    const {
      items: menuItems,
      skipped,
      tooDeep,
    } = await this.buildMenu(tenantId, nodeGroupId, titleField);
    const skippedCount = skipped.length;

    if (menuItems.length === 0) {
      return {
        success: true,
        message:
          skippedCount > 0
            ? 'No menu items could be built (all nodes missing GIDs)'
            : 'No menu-eligible nodes found',
        itemCount: 0,
        skippedCount,
      };
    }
    if (tooDeep.length > 0) {
      this.logger.warn(
        `${tooDeep.length} menu pages are deeper than Shopify's 3 levels and left out`,
      );
    }

    this.logger.log(`Built ${menuItems.length} top-level menu items`);

    // Upsert the menu in Shopify
    const existingMenu = await this.shopifyApiService.findMenuByHandle(
      credentials,
      menuHandle,
    );

    let menuId: string;
    if (existingMenu) {
      this.logger.log(`Updating existing menu: ${existingMenu.id}`);
      const result = await this.shopifyApiService.updateMenu(
        credentials,
        existingMenu.id,
        menuTitle,
        menuItems,
      );
      menuId = result.id;
    } else {
      this.logger.log(`Creating new menu with handle: ${menuHandle}`);
      const result = await this.shopifyApiService.createMenu(
        credentials,
        menuTitle,
        menuHandle,
        menuItems,
      );
      menuId = result.id;
    }

    // Store the menu GID in SyncResource
    await this.syncResourceService.upsert(tenantId, {
      provider: 'shopify',
      resourceType: 'menu',
      resourceId: menuHandle,
      targetType: 'menu',
      externalId: menuId,
      externalHandle: menuHandle,
      syncStatus: 'synced',
    });

    const totalItems = countMenuItems(menuItems);

    return {
      success: true,
      message: `Menu "${menuTitle}" synced with ${totalItems} items${skippedCount > 0 ? ` (${skippedCount} nodes skipped — no GID)` : ''}`,
      menuId,
      itemCount: totalItems,
      skippedCount,
    };
  }

  /**
   * The menu items from the active menu pages (`isMenuItem`), each linking to its
   * Shopify object, ordered as lists show them; shared by the sync and its preview.
   */
  private async buildMenu(
    tenantId: string,
    nodeGroupId: string | undefined,
    titleField: string,
  ): Promise<BuiltMenu> {
    const where: Prisma.NodeWhereInput = {
      tenantId,
      isMenuItem: true,
      isActive: true,
      ...(nodeGroupId && { nodeGroupId }),
    };
    const nodes = await this.prisma.node.findMany({
      where,
      select: {
        id: true,
        name: true,
        slug: true,
        title: true,
        shortDescription: true,
        seoTitle: true,
        imageAltText: true,
        position: true,
        isActive: true,
        isMenuItem: true,
        parentId: true,
        entity: { select: { name: true, slug: true } },
        nodeType: { select: { key: true, label: true } },
        nodeGroup: { select: { name: true } },
        parent: { select: { name: true, slug: true } },
      },
      orderBy: { position: 'desc' },
    });
    if (nodes.length === 0) {
      return { items: [], skipped: [], tooDeep: [] };
    }
    this.logger.log(
      `Found ${nodes.length} menu-eligible nodes for tenant ${tenantId}`,
    );

    // What each node links to in Shopify
    const links = await this.menuLinks(
      tenantId,
      nodes.map((node) => node.id),
    );
    const skipped = nodes
      .filter((node) => !links.has(node.id))
      .map((node) => ({ nodeId: node.id, name: node.name }));
    for (const node of skipped) {
      this.logger.warn(
        `Node "${node.name}" (${node.nodeId}) has no synced Shopify GID, skipping`,
      );
    }

    const tooDeep: LeftOut[] = [];
    const items = this.treeToMenuItems(
      this.buildTree(nodes),
      links,
      1,
      titleField,
      tooDeep,
    );
    return { items, skipped, tooDeep };
  }

  /**
   * A node with a collection links straight to it: its metaobject page would only
   * forward there. Other nodes link to their metaobject page.
   */
  private async menuLinks(
    tenantId: string,
    nodeIds: string[],
  ): Promise<Map<string, MenuLink>> {
    const records = await this.prisma.syncResource.findMany({
      where: {
        tenantId,
        provider: 'shopify',
        resourceType: 'node',
        resourceId: { in: nodeIds },
        targetType: { in: ['metaobject', 'collection'] },
        externalId: { not: null },
        syncStatus: { notIn: UNLINKABLE_STATUSES },
      },
      select: { resourceId: true, targetType: true, externalId: true },
    });
    const links = new Map<string, MenuLink>();
    for (const record of records) {
      if (!record.externalId) continue;
      const isCollection = record.targetType === 'collection';
      if (!isCollection && links.has(record.resourceId)) continue;
      links.set(record.resourceId, {
        type: isCollection ? 'COLLECTION' : 'METAOBJECT',
        resourceId: record.externalId,
      });
    }
    return links;
  }

  /**
   * Resolve a dot-notation titleField path against a node.
   * Falls back to node.name if the resolved value is empty.
   */
  private resolveTitleField(node: NodeForMenu, titleField: string): string {
    const parts = titleField.split('.');
    let value: unknown = node;
    for (const part of parts) {
      if (value == null || typeof value !== 'object') {
        value = null;
        break;
      }
      value = (value as Record<string, unknown>)[part];
    }
    return typeof value === 'string' && value.trim() ? value : node.name;
  }

  /**
   * Build a hierarchy tree from flat nodes.
   * Only includes nodes that have a Shopify GID or whose descendants have GIDs.
   */
  private buildTree(nodes: NodeForMenu[]): MenuTreeNode[] {
    const nodeMap = new Map<string, MenuTreeNode>();
    const nodeIds = new Set(nodes.map((n) => n.id));

    // Create tree nodes
    for (const node of nodes) {
      nodeMap.set(node.id, { ...node, children: [] });
    }

    // Link children to parents
    const roots: MenuTreeNode[] = [];
    for (const node of nodes) {
      const treeNode = nodeMap.get(node.id)!;

      if (node.parentId && nodeIds.has(node.parentId)) {
        // Parent is also a menu node — attach as child
        const parent = nodeMap.get(node.parentId)!;
        parent.children.push(treeNode);
      } else {
        // Root-level node (parent is null or parent isn't a menu node)
        roots.push(treeNode);
      }
    }

    // Sort children by position descending at each level
    const sortChildren = (nodes: MenuTreeNode[]) => {
      nodes.sort((a, b) => b.position - a.position);
      for (const node of nodes) {
        sortChildren(node.children);
      }
    };

    sortChildren(roots);

    return roots;
  }

  /**
   * Convert tree nodes to Shopify MenuItemInput recursively.
   * Enforces max 3 levels of nesting (Shopify limit).
   */
  private treeToMenuItems(
    nodes: MenuTreeNode[],
    links: Map<string, MenuLink>,
    depth: number,
    titleField: string,
    tooDeep: LeftOut[],
  ): ShopifyMenuItemInput[] {
    const items: ShopifyMenuItemInput[] = [];

    for (const node of nodes) {
      const link = links.get(node.id);
      if (!link) continue; // Skip nodes without GID

      const item: ShopifyMenuItemInput = {
        title: this.resolveTitleField(node, titleField),
        ...link,
      };

      // Shopify allows max 3 levels of nesting
      if (depth < 3 && node.children.length > 0) {
        const childItems = this.treeToMenuItems(
          node.children,
          links,
          depth + 1,
          titleField,
          tooDeep,
        );
        if (childItems.length > 0) {
          item.items = childItems;
        }
      } else if (depth >= 3) {
        tooDeep.push(...descendantsWithLinks(node.children, links));
      }

      items.push(item);
    }

    return items;
  }
}

/** The pages under a too-deep item that the menu would have shown. */
function descendantsWithLinks(
  nodes: MenuTreeNode[],
  links: Map<string, MenuLink>,
): LeftOut[] {
  return nodes.flatMap((node) => [
    ...(links.has(node.id) ? [{ nodeId: node.id, name: node.name }] : []),
    ...descendantsWithLinks(node.children, links),
  ]);
}

function toPreviewItem(item: ShopifyMenuItemInput): MenuPreviewItem {
  return {
    title: item.title,
    type: item.type,
    resourceId: item.resourceId ?? null,
    url: item.url ?? null,
    items: (item.items ?? []).map(toPreviewItem),
  };
}
