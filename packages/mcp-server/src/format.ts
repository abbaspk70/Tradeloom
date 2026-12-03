import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { NodeResponse, NodeTreeNodeResponse } from '@tradeloom/contracts';
import { ApiError } from './api';

/** A tool's answer as JSON text. */
export function asJson(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}

export function asText(text: string): CallToolResult {
  return { content: [{ type: 'text', text }] };
}

/**
 * Runs a tool and turns a failure into an error result the agent can read and act on
 * (a 400 lists what to fix), instead of a protocol error.
 */
export async function guarded(
  run: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  try {
    return await run();
  } catch (error) {
    const message =
      error instanceof ApiError || error instanceof Error
        ? error.message
        : 'The tool failed';
    return { isError: true, content: [{ type: 'text', text: message }] };
  }
}

/** A page in a list: what places and identifies it, not its texts. */
export function pageSummary(page: NodeResponse) {
  return {
    id: page.id,
    name: page.name,
    slug: page.slug,
    parentId: page.parentId,
    position: page.position,
    isPrimary: page.isPrimary,
    isMenuItem: page.isMenuItem,
    isActive: page.isActive,
    nodeGroupId: page.nodeGroupId,
    nodeTypeId: page.nodeTypeId,
    entityId: page.entityId,
    updatedAt: page.updatedAt,
  };
}

const MAX_TREE_LINES = 1500;

/**
 * A tree as indented lines, in list order (first shown first): name, id and flags.
 * Deeper levels than maxDepth are counted, not listed.
 */
export function treeText(
  roots: NodeTreeNodeResponse[],
  maxDepth: number,
): string {
  const lines: string[] = [];
  let cut = false;
  const walk = (items: NodeTreeNodeResponse[], depth: number) => {
    for (const item of items) {
      if (lines.length >= MAX_TREE_LINES) {
        cut = true;
        return;
      }
      const flags = [
        item.isPrimary && 'primary',
        item.isMenuItem && 'menu',
        !item.isActive && 'inactive',
      ].filter(Boolean);
      const hidden =
        depth + 1 >= maxDepth && item.children.length > 0
          ? ` — ${item.children.length} children not shown`
          : '';
      lines.push(
        `${'  '.repeat(depth)}- ${item.name} [${item.id}]${flags.length ? ` (${flags.join(', ')})` : ''}${hidden}`,
      );
      if (depth + 1 < maxDepth) walk(item.children, depth + 1);
    }
  };
  walk(roots, 0);
  if (cut)
    lines.push(
      `… cut at ${MAX_TREE_LINES} lines: ask for a smaller subtree (rootId) or depth`,
    );
  return lines.length ? lines.join('\n') : 'No pages.';
}
