# Page placements: one page shown under a second parent

Status: proposed 2026-12-13, not decided. Nothing built. Until it is, the workaround is a link in the second parent's text (below).

## The case

The MacBook page (`laga-macbook`, "MacBook-reparation") belongs under **Laga Datorer** (laptops) and also under **Laga Apple** (next to iPhone, iPad and Apple Watch). Customers look for it in both places.

A page has exactly one `parentId`, and everything that shows the hierarchy is built from it:

| Where | Built from | Today |
|---|---|---|
| A page's list of child pages on the store (`category.children`) | `SourceDataService.node()` → `children` (`parentId`, position desc), mapped `children[].id` → `fields.children` | MacBook is listed on Laga Datorer only |
| Store menu (`main-menu`) | `MenuSyncService.buildTree` (`parentId`, position desc, 3 levels) | MacBook is under Datorer only |
| Breadcrumb and URL path (`path_slugs`) | `nodePathSlugs` (`parentId` chain) | laga › laga-datorer › laga-macbook |
| Tradeloom's page tree and the connector's `find_pages` (`parentId`) | `parentId` | under Datorer only |
| Related pages (`related_categories`) | same entity and group | none for MacBook; not a way to place a page |

Today's workaround: a sentence with a link in the second parent's text ("Har du en MacBook? Läs mer om MacBook-reparation", `/pages/categories/laga-macbook`). It reaches the store at once. But it isn't in the second parent's list of child pages or in the menu.

**Rejected:** a second copy of the page. Two pages with the same text compete in search results, the same problem as the quality pages (repair-page-data.md item 22a), and every edit has to be made twice.

## Proposal

A page keeps its one **main parent** (`parentId`). It can also be **placed** under other pages. A placement lists the page among that parent's child pages and in the menu under it, at its own position. The page keeps one address, one breadcrumb and one SEO identity, all from the main parent.

### Model

```prisma
// A page shown under a second parent as well as its own (docs/design/page-placements.md)
model NodePlacement {
  id        String   @id @default(uuid())
  position  Int      @default(0) // its place among the parent's children, same scale as Node.position
  createdAt DateTime @default(now())

  nodeId   String
  node     Node   @relation("PlacedNode", fields: [nodeId], references: [id], onDelete: Cascade)
  parentId String
  parent   Node   @relation("PlacementParent", fields: [parentId], references: [id], onDelete: Cascade)
  tenantId String
  tenant   Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)

  @@unique([nodeId, parentId])
  @@index([tenantId, parentId])
}
```

This uses a table, not a `secondaryParentIds` array, for two reasons: each placement needs its own position, and deletes must cascade from both sides.

### Rules

1. **Not under its main parent or itself:** a placement under the page's own main parent, or under the page itself, is refused (400).
2. **No cycles:** a page can't be placed under one of its own descendants. The check is `wouldCreateParentCycle`, the same as for a new parent. The menu and the children lists would otherwise loop. Moving a page (a new `parentId`) also checks its placements, and vice versa.
3. **Tenant scoping:** both pages are looked up with `findOne(tenantId, id)`, and the placement carries `tenantId`.
4. **One address:** `pathSlugs`, the handle and the breadcrumb come from the main parent only. A placed page is never synced twice.
5. **Order:** within a parent, real children and placed pages share one order: position desc, then id. Reordering a parent's children takes the ids shown in that list (page ids). A page id that is placed there, not a real child, updates the placement's position. Positions are written descending (`totalItems - 1 - index`), as now.
6. **Active and menu flags:** a placement follows the page. An inactive page, or one that isn't a menu item, is left out of the second parent's list and menu exactly as it is left out under its main parent.
7. **Deleting:**
   - Deleting the page or the second parent removes the placement (cascade).
   - `deleteImpact` names the placements that would go: "shown under N other pages".
   - Deleting the second parent never deletes the placed page; only the placement goes. So `descendantIds`, which decides what a page delete takes with it, follows `parentId` only.
   - After the commit, `announceCascade` re-syncs the parents that lose a listed page.

### Sync and store

- **Children lists:** `SourceDataService.node()` merges `children` with the placed pages, using the rule-5 order. Each item gets `placed: true`, so a theme can mark it if it wants to. `children[].id` keeps working unchanged: Shopify's `children` field is a list of references, and the placed page's metaobject already exists.
- **Dependent sync:** two new `NODE_RULES` plus a placement event:
  - A placement created, removed or reordered re-syncs the parent: membership.
  - A placed page's name or slug changing re-syncs the second parent, the same rule as for real children (`copied: ['name', 'slug']`).
  - Placements are a node-service write. They publish a `node.updated` for the parent with its unchanged snapshot as `previous` (as reorders do), so nothing else follows.
- **Menu Sync:**
  - `buildMenu` adds each placement as a second menu item under the second parent, linking to the same metaobject. Shopify menus allow the same resource twice.
  - `buildTree` today keys items by node id. It needs one tree item per placement, so the nested items under the placed page appear under both.
  - The 3-level limit applies per path; a deeper placement is reported in `tooDeep` like any other page.
  - `diffMenus` matches items by what they open. An item opening the same page under two parents must count as two items, so the matching key becomes link plus parent.
- **SEO:**
  - One page and one URL, so there's no duplicate content.
  - The breadcrumb JSON-LD, if the theme prints one, follows `path_slugs`, the main parent.

### Screens and connector

- **Page form:** a field "Also shown under" picks pages with the server-side page search (`/nodes?search=`), excluding the page, its main parent and its descendants.
- **Page tree:**
  - A placed page appears under the second parent too, marked with a link icon and "main: Laga Datorer".
  - Dragging it there reorders the placement. "Move here" is a separate action that makes it the main parent.
- **Delete confirm:** the impact names the placements (`confirmDeleteWithImpact`).
- **CSV:**
  - Pages export an `also_under` column: slugs separated by `|`, resolved on import with `RecordIndex`.
  - An empty cell clears the placements; `-` keeps them, like other clearable columns.
- **Connector:**
  - `get_page` shows the placements.
  - `find_pages` with `parentId` lists placed pages with `placed: true`.
  - `draft_page_updates` gets `alsoUnder` (page ids, the whole list).
  - `draft_reorder` accepts placed page ids under their second parent.
  - The content guidelines need no change.
- **Contracts:**
  - `NodePlacementRecordSchema` comes from `contracts:generate`.
  - The node response gets `placements`; the tree response gets placed children with `placed: true`.
  - The update body gets `alsoUnder: z.array(z.guid()).max(20).nullish()`.

## Steps

1. Schema, migration and contracts; node-service writes with checks 1–3; delete impact and cascade; specs for the cycle check, the scoping and the impact.
2. Sync data and dependent rules: children merge, rules, characterization snapshot update. Check on the throwaway stack with the dev store: place a page, rename it, reorder it, delete both sides.
3. Menu Sync: tree per placement, preview diff key; dev store check of a duplicated item.
4. Screens (page form, tree, delete confirm) and CSV.
5. Connector tools and README.
6. Live:
   - place MacBook under Laga Apple;
   - one-resource sync of Laga Apple, then check its list of child pages on phoneneed.se;
   - Menu Sync with the preview checked first;
   - remove the link sentence from Laga Apple's text if it becomes redundant.

Estimate: two to three days, most of it in steps 2 and 3.

## Risks

- **Menu Sync replaces the whole menu.** A wrong diff key would show the duplicated item as removed and added on every sync. The preview must show nothing to change after a second sync.
- **The theme's child-page grid** may assume every child has `parent_category` equal to the page it's shown on, for example in a breadcrumb or an "active" state. Check `fields.children` rendering on Laga Apple before step 6.
- **Reorder ids:** a page id that is both a real child somewhere and placed here must resolve by the parent being reordered, never by id alone.
- **Bulk sync:** Stage 2 resolves `children[].id` through `SyncResource` as now. A placed page synced after the second parent is a pending reference that heals on its first sync, like any new child.

## Open questions (the shop)

1. Should a placed page show in the **menu** under both parents, or only in the second parent's **list of child pages** on its page?
2. Should the store mark placed pages, for example "Även under Datorer"? If not, `placed` stays unused by the theme.
3. Is MacBook the only case, or do other pages need it (laptop brands under their brand pages, consoles under Sony)? If it stays one page, the text link is enough and this isn't worth building.
