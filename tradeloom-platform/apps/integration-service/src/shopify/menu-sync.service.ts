import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { SyncStatus } from '@prisma/client';
import { PrismaService } from '@app/shared';
import {
  ShopifyApiService,
  ShopifyCredentials,
  ShopifyMenuItemInput,
  ShopifyMenuResult,
} from '../providers/shopify/shopify-api.service';
import { SyncResourceService } from '../sync-resources/sync-resource.service';
import { ConnectionCredentialsService } from '../providers/connection-credentials.service';
import type { MenuSyncResult } from '@app/shared';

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
    private readonly connectionCredentials: ConnectionCredentialsService,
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
    const connection = await this.prisma.externalConnection.findFirst({
      where: { tenantId, provider: 'shopify', isActive: true },
    });

    if (!connection) {
      throw new NotFoundException('No active Shopify connection found');
    }

    const credentials =
      this.connectionCredentials.read<ShopifyCredentials>(connection);
    return this.shopifyApiService.findMenuByHandle(credentials, menuHandle);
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
    // 1. Get Shopify connection credentials
    const connection = await this.prisma.externalConnection.findFirst({
      where: { tenantId, provider: 'shopify', isActive: true },
    });

    if (!connection) {
      throw new NotFoundException('No active Shopify connection found');
    }

    const credentials =
      this.connectionCredentials.read<ShopifyCredentials>(connection);

    // 2. Fetch menu-eligible nodes
    const whereClause: Record<string, unknown> = {
      tenantId,
      isMenuItem: true,
      isActive: true,
    };

    if (nodeGroupId) {
      whereClause.nodeGroupId = nodeGroupId;
    }

    const nodes = await this.prisma.node.findMany({
      where: whereClause,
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
      return {
        success: true,
        message: 'No menu-eligible nodes found',
        itemCount: 0,
        skippedCount: 0,
      };
    }

    this.logger.log(
      `Found ${nodes.length} menu-eligible nodes for tenant ${tenantId}`,
    );

    // 3. Look up what each node links to in Shopify
    const links = await this.menuLinks(
      tenantId,
      nodes.map((node) => node.id),
    );
    let skippedCount = 0;
    for (const node of nodes) {
      if (links.has(node.id)) continue;
      this.logger.warn(
        `Node "${node.name}" (${node.id}) has no synced Shopify GID, skipping`,
      );
      skippedCount++;
    }

    // 4. Build hierarchy tree
    const tree = this.buildTree(nodes);

    // 5. Transform tree to Shopify menu items
    const menuItems = this.treeToMenuItems(tree, links, 1, titleField);

    if (menuItems.length === 0) {
      return {
        success: true,
        message: 'No menu items could be built (all nodes missing GIDs)',
        itemCount: 0,
        skippedCount,
      };
    }

    this.logger.log(`Built ${menuItems.length} top-level menu items`);

    // 6. Upsert the menu in Shopify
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

    // 7. Store the menu GID in SyncResource
    await this.syncResourceService.upsert(tenantId, {
      provider: 'shopify',
      resourceType: 'menu',
      resourceId: menuHandle,
      targetType: 'menu',
      externalId: menuId,
      externalHandle: menuHandle,
      syncStatus: 'synced',
    });

    const totalItems = this.countMenuItems(menuItems);

    return {
      success: true,
      message: `Menu "${menuTitle}" synced with ${totalItems} items${skippedCount > 0 ? ` (${skippedCount} nodes skipped — no GID)` : ''}`,
      menuId,
      itemCount: totalItems,
      skippedCount,
    };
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
        );
        if (childItems.length > 0) {
          item.items = childItems;
        }
      } else if (depth >= 3 && node.children.length > 0) {
        this.logger.warn(
          `Node "${node.name}" has children at depth ${depth + 1} which exceeds Shopify's 3-level limit, skipping children`,
        );
      }

      items.push(item);
    }

    return items;
  }

  /**
   * Count total menu items including nested children.
   */
  private countMenuItems(items: ShopifyMenuItemInput[]): number {
    let count = 0;
    for (const item of items) {
      count++;
      if (item.items) {
        count += this.countMenuItems(item.items);
      }
    }
    return count;
  }
}
