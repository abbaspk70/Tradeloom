'use client';

import { useTranslations } from 'use-intl';
import React, { useState, useCallback, useEffect } from 'react';
import type { EntityTreeNode } from '@/types';
import { descendantIds, findInTree, flattenTree } from '@/lib/tree';
import { Thumbnail } from '@/components/legacy';

const ENTITY_TREE_STORAGE_KEY = 'entity-tree-expanded-state';

interface DragInfo {
  draggedId: string;
  draggedParentId: string | null;
  targetId: string | null;
  targetParentId: string | null;
  position: 'before' | 'after' | null;
}

interface EntityTreeViewProps {
  nodes: EntityTreeNode[];
  selectedId?: string;
  onSelect: (entity: EntityTreeNode) => void;
  onEdit: (entity: EntityTreeNode) => void;
  onDelete: (entity: EntityTreeNode) => void;
  onAddChild: (parentId: string) => void;
  onReorder?: (entityId: string, targetParentId: string | null, newPosition: number, siblingIds: string[]) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onSelectionChange?: (selectedIds: Set<string>) => void;
}

export function EntityTreeView({
  nodes,
  selectedId,
  onSelect,
  onEdit,
  onDelete,
  onAddChild,
  onReorder,
  selectable = false,
  selectedIds = new Set(),
  onSelectionChange,
}: EntityTreeViewProps) {
  const [dragInfo, setDragInfo] = useState<DragInfo | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    // Initialize from localStorage
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(ENTITY_TREE_STORAGE_KEY);
        if (stored) {
          return new Set(JSON.parse(stored));
        }
      } catch {
        // Ignore parsing errors
      }
    }
    // Default: all nodes expanded
    return new Set<string>();
  });
  const [isInitialized, setIsInitialized] = useState(false);

  // Expand every branch the first time nodes arrive, unless an expanded state was stored
  if (!isInitialized && nodes.length > 0) {
    setIsInitialized(true);
    const stored = typeof window !== 'undefined' ? localStorage.getItem(ENTITY_TREE_STORAGE_KEY) : null;
    if (!stored) {
      setExpandedIds(new Set(flattenTree(nodes).filter((node) => node.children?.length).map((node) => node.id)));
    }
  }

  // Save to localStorage when expandedIds changes
  useEffect(() => {
    if (isInitialized && typeof window !== 'undefined') {
      localStorage.setItem(ENTITY_TREE_STORAGE_KEY, JSON.stringify([...expandedIds]));
    }
  }, [expandedIds, isInitialized]);

  const toggleExpanded = useCallback((nodeId: string) => {
    setExpandedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId);
      } else {
        newSet.add(nodeId);
      }
      return newSet;
    });
  }, []);


  // Handle checkbox toggle
  const handleCheckboxChange = useCallback((node: EntityTreeNode, checked: boolean) => {
    if (!onSelectionChange) return;
    const newSelected = new Set(selectedIds);
    const descendants = descendantIds(node);

    if (checked) {
      newSelected.add(node.id);
      descendants.forEach(id => newSelected.add(id));
    } else {
      newSelected.delete(node.id);
      descendants.forEach(id => newSelected.delete(id));
    }

    onSelectionChange(newSelected);
  }, [selectedIds, onSelectionChange]);


  // Get siblings of a node
  const getSiblings = useCallback((parentId: string | null): EntityTreeNode[] => {
    if (!parentId) return nodes;
    const parent = findInTree(parentId, nodes);
    return parent?.children || [];
  }, [nodes]);

  const handleDragStart = useCallback((e: React.DragEvent, node: EntityTreeNode) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);
    setDragInfo({
      draggedId: node.id,
      draggedParentId: node.parentId || null, // Normalize undefined to null
      targetId: null,
      targetParentId: null,
      position: null,
    });
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, node: EntityTreeNode) => {
    e.preventDefault();
    if (!dragInfo || dragInfo.draggedId === node.id) return;

    // Normalize parentId for comparison (undefined -> null)
    const draggedParentId = dragInfo.draggedParentId || null;
    const targetParentId = node.parentId || null;

    // Only allow reordering within siblings (same parent)
    if (draggedParentId !== targetParentId) {
      e.dataTransfer.dropEffect = 'none';
      return;
    }

    e.dataTransfer.dropEffect = 'move';

    const rect = e.currentTarget.getBoundingClientRect();
    const y = e.clientY - rect.top;
    const height = rect.height;

    // Only before or after - no "inside" option
    const position: 'before' | 'after' = y < height / 2 ? 'before' : 'after';

    if (dragInfo.targetId !== node.id || dragInfo.position !== position) {
      setDragInfo({
        ...dragInfo,
        targetId: node.id,
        targetParentId: node.parentId,
        position,
      });
    }
  }, [dragInfo]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    // Only clear if leaving the tree entirely
    const relatedTarget = e.relatedTarget as HTMLElement;
    if (!e.currentTarget.contains(relatedTarget)) {
      setDragInfo(prev => prev ? { ...prev, targetId: null, position: null } : null);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, targetNode: EntityTreeNode) => {
    e.preventDefault();
    if (!dragInfo || !onReorder) return;

    const { draggedId, position } = dragInfo;
    if (!position || draggedId === targetNode.id) {
      setDragInfo(null);
      return;
    }

    // Normalize parentId for comparison (undefined -> null)
    const draggedParentId = dragInfo.draggedParentId || null;
    const targetParentId = targetNode.parentId || null;

    // Only allow reordering within siblings (same parent)
    if (draggedParentId !== targetParentId) {
      setDragInfo(null);
      return;
    }

    // Get siblings and calculate new position
    const siblings = getSiblings(targetParentId);
    const targetIndex = siblings.findIndex(s => s.id === targetNode.id);
    const newPosition = position === 'before' ? targetIndex : targetIndex + 1;

    // Calculate new sibling order
    const siblingIds = siblings
      .filter(s => s.id !== draggedId)
      .map(s => s.id);

    // Insert dragged item at new position
    siblingIds.splice(newPosition, 0, draggedId);

    onReorder(draggedId, targetParentId, newPosition, siblingIds);
    setDragInfo(null);
  }, [dragInfo, onReorder, getSiblings]);

  const handleDragEnd = useCallback(() => {
    setDragInfo(null);
  }, []);

  return (
    <div className="space-y-1">
      {nodes.map((node) => (
        <TreeNode
          key={node.id}
          node={node}
          level={0}
          selectedId={selectedId}
          onSelect={onSelect}
          onEdit={onEdit}
          onDelete={onDelete}
          onAddChild={onAddChild}
          dragInfo={dragInfo}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onDragEnd={handleDragEnd}
          isDraggable={!!onReorder}
          selectable={selectable}
          selectedIds={selectedIds}
          onCheckboxChange={handleCheckboxChange}
          expandedIds={expandedIds}
          onToggleExpanded={toggleExpanded}
        />
      ))}
    </div>
  );
}

interface TreeNodeProps {
  node: EntityTreeNode;
  level: number;
  selectedId?: string;
  onSelect: (entity: EntityTreeNode) => void;
  onEdit: (entity: EntityTreeNode) => void;
  onDelete: (entity: EntityTreeNode) => void;
  onAddChild: (parentId: string) => void;
  dragInfo: DragInfo | null;
  onDragStart: (e: React.DragEvent, node: EntityTreeNode) => void;
  onDragOver: (e: React.DragEvent, node: EntityTreeNode) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, node: EntityTreeNode) => void;
  onDragEnd: () => void;
  isDraggable: boolean;
  selectable: boolean;
  selectedIds: Set<string>;
  onCheckboxChange: (node: EntityTreeNode, checked: boolean) => void;
  expandedIds: Set<string>;
  onToggleExpanded: (nodeId: string) => void;
}

function TreeNode({
  node,
  level,
  selectedId,
  onSelect,
  onEdit,
  onDelete,
  onAddChild,
  dragInfo,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  isDraggable,
  selectable,
  selectedIds,
  onCheckboxChange,
  expandedIds,
  onToggleExpanded,
}: TreeNodeProps) {
  const t = useTranslations('entities.treeView');
  const hasChildren = node.children && node.children.length > 0;
  const isExpanded = expandedIds.has(node.id);
  const isSelected = node.id === selectedId;
  const isChecked = selectedIds.has(node.id);
  const isDragging = dragInfo?.draggedId === node.id;
  const isDropTarget = dragInfo?.targetId === node.id;
  const dropPosition = isDropTarget ? dragInfo?.position : null;

  // Determine drop indicator styling
  const getDropIndicatorClass = () => {
    if (!isDropTarget || !dropPosition) return '';
    switch (dropPosition) {
      case 'before':
        return 'before:absolute before:left-0 before:right-0 before:top-0 before:h-0.5 before:bg-blue-500';
      case 'after':
        return 'after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-blue-500';
      default:
        return '';
    }
  };

  return (
    <div>
      {/* The row selects on a click; the keyboard selects with the name's button */}
      <div
        draggable={isDraggable}
        onDragStart={(e) => onDragStart(e, node)}
        onDragOver={(e) => onDragOver(e, node)}
        onDragLeave={onDragLeave}
        onDrop={(e) => onDrop(e, node)}
        onDragEnd={onDragEnd}
        className={`
          group flex items-center gap-2 py-2 px-3 rounded-lg cursor-pointer
          transition-colors duration-150 relative
          ${isSelected ? 'bg-blue-50 border border-blue-200' : 'hover:bg-gray-50'}
          ${isDragging ? 'opacity-50' : ''}
          ${getDropIndicatorClass()}
        `}
        style={{ paddingLeft: `${level * 24 + 12}px` }}
        onClick={() => onSelect(node)}
      >
        {/* Checkbox for selection */}
        {selectable && (
          <input
            type="checkbox"
            checked={isChecked}
            onChange={(e) => {
              e.stopPropagation();
              onCheckboxChange(node, e.target.checked);
            }}
            onClick={(e) => e.stopPropagation()}
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
        )}

        {/* Drag Handle */}
        {isDraggable && (
          <div className="flex-shrink-0 cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-600">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
            </svg>
          </div>
        )}

        {/* Expand/Collapse Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpanded(node.id);
          }}
          aria-label={isExpanded ? t('collapse', { name: node.name }) : t('expand', { name: node.name })}
          aria-expanded={isExpanded}
          tabIndex={hasChildren ? undefined : -1}
          className={`p-0.5 rounded hover:bg-gray-200 ${!hasChildren ? 'invisible' : ''}`}
        >
          <svg
            aria-hidden="true"
            className={`w-4 h-4 text-gray-500 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Icon */}
        <div className="flex-shrink-0">
          {node.image ? (
            <Thumbnail src={node.image} alt={node.imageAltText || node.name} size={24} className="w-6 h-6 rounded object-cover" />
          ) : (
            <div className="w-6 h-6 rounded bg-gray-200 flex items-center justify-center">
              <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
              </svg>
            </div>
          )}
        </div>

        {/* Name: selects the record (the keyboard's way to the row's click) */}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onSelect(node); }}
          aria-current={isSelected ? 'true' : undefined}
          className={`text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded flex-1 text-sm truncate ${isSelected ? 'font-medium text-blue-900' : 'text-gray-700'}`}
        >
          {node.name}
        </button>

        {/* Actions */}
        <div className="hidden group-hover:flex group-focus-within:flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); onAddChild(node.id); }}
            className="p-1 rounded hover:bg-gray-200 text-gray-500 hover:text-gray-700"
            title={t('addChild')}
            aria-label={t('addChildTo', { name: node.name })}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(node); }}
            className="p-1 rounded hover:bg-gray-200 text-gray-500 hover:text-gray-700"
            title={t('edit')}
            aria-label={t('editName', { name: node.name })}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(node); }}
            className="p-1 rounded hover:bg-red-100 text-gray-500 hover:text-red-600"
            title={t('delete')}
            aria-label={t('deleteName', { name: node.name })}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>

        {/* Children count badge */}
        {hasChildren && (
          <span className="text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
            {node.children.length}
          </span>
        )}
      </div>

      {/* Children */}
      {hasChildren && isExpanded && (
        <div>
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              level={level + 1}
              selectedId={selectedId}
              onSelect={onSelect}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddChild={onAddChild}
              dragInfo={dragInfo}
              onDragStart={onDragStart}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onDragEnd={onDragEnd}
              isDraggable={isDraggable}
              selectable={selectable}
              selectedIds={selectedIds}
              onCheckboxChange={onCheckboxChange}
              expandedIds={expandedIds}
              onToggleExpanded={onToggleExpanded}
            />
          ))}
        </div>
      )}
    </div>
  );
}
