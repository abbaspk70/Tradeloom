'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { useAuth } from '@/contexts/AuthContext';
import { nodeGroupApi, ApiError } from '@/lib/api';
import { PageHeader, Card, Button, EmptyState, Modal } from '@/components/legacy';
import type { NodeGroup, CreateNodeGroupData } from '@/types';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// Drag Handle Icon
function DragHandleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
    </svg>
  );
}

// Sortable Node Group Item
function SortableNodeGroupItem({
  group,
  onEdit,
  onDelete,
}: {
  group: NodeGroup;
  onEdit: (group: NodeGroup) => void;
  onDelete: (group: NodeGroup) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isSortableDragging,
  } = useSortable({ id: group.id });
  const t = useTranslations('nodeGroups');
  const tk = useTranslations('catalog');

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`
        bg-white border rounded-xl p-4
        ${isSortableDragging ? 'opacity-50 shadow-lg ring-2 ring-blue-400' : 'shadow-sm hover:shadow-md'}
        transition-all duration-200
      `}
    >
      <div className="flex items-center gap-4">
        {/* Drag Handle */}
        <button
          {...attributes}
          {...listeners}
          className="flex-shrink-0 p-2 rounded-lg hover:bg-gray-100 cursor-grab active:cursor-grabbing text-gray-500 hover:text-gray-600 transition-colors touch-none"
          title={tk('dragToReorder')}
          aria-label={tk('dragToReorder')}
        >
          <DragHandleIcon className="w-5 h-5" />
        </button>

        {/* Icon */}
        <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-gray-50 to-gray-100 border border-gray-200 flex items-center justify-center overflow-hidden">
          {group.iconUrl ? (
            <img src={group.iconUrl} alt={group.name} className="w-8 h-8 object-contain" />
          ) : (
            <svg className="w-6 h-6 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          )}
        </div>

        {/* Name and Position */}
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold text-gray-900 truncate">{group.name}</h2>
          <p className="text-sm text-gray-500">{t('position', { position: group.position })}</p>
        </div>

        {/* Actions */}
        <div className="flex gap-1">
          <button
            onClick={() => onEdit(group)}
            className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-blue-600 transition-colors"
            title={tk('edit')}
            aria-label={t('editName', { name: group.name })}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button
            onClick={() => onDelete(group)}
            className="p-2 rounded-lg hover:bg-red-50 text-gray-500 hover:text-red-600 transition-colors"
            title={tk('delete')}
            aria-label={t('deleteName', { name: group.name })}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

// Drag Overlay Item (shown while dragging)
function DragOverlayItem({ group }: { group: NodeGroup }) {
  const t = useTranslations('nodeGroups');
  return (
    <div className="bg-white border-2 border-blue-400 rounded-xl p-4 shadow-2xl rotate-2 scale-105">
      <div className="flex items-center gap-4">
        <div className="flex-shrink-0 p-2 rounded-lg bg-blue-50 text-blue-500">
          <DragHandleIcon className="w-5 h-5" />
        </div>
        <div className="flex-shrink-0 w-12 h-12 rounded-xl bg-gradient-to-br from-gray-50 to-gray-100 border border-gray-200 flex items-center justify-center overflow-hidden">
          {group.iconUrl ? (
            <img src={group.iconUrl} alt={group.name} className="w-8 h-8 object-contain" />
          ) : (
            <svg className="w-6 h-6 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="text-base font-semibold text-gray-900 truncate">{group.name}</h2>
          <p className="text-sm text-gray-500">{t('position', { position: group.position })}</p>
        </div>
      </div>
    </div>
  );
}

export default function NodeGroupsPage() {
  const t = useTranslations('nodeGroups');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
  const [nodeGroups, setNodeGroups] = useState<NodeGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingNodeGroup, setEditingNodeGroup] = useState<NodeGroup | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const loadGroups = useCallback(
    (token: string) =>
      nodeGroupApi
        .getAll(token)
        // Sort by position descending
        .then((data) => setNodeGroups([...data].sort((a, b) => b.position - a.position)))
        .catch((err: unknown) => {
          if (err instanceof ApiError) setError(err.message);
        })
        .finally(() => setIsLoading(false)),
    [],
  );

  const fetchData = useCallback(async () => {
    const token = getToken();
    if (token) await loadGroups(token);
  }, [getToken, loadGroups]);

  // The first load sets state only when the answer arrives
  useEffect(() => {
    const token = getToken();
    if (token) loadGroups(token);
  }, [getToken, loadGroups]);

  const handleCreate = async (data: CreateNodeGroupData) => {
    const token = getToken();
    if (!token) throw new Error(tc('unexpectedError'));
    await nodeGroupApi.create(token, data);
    await fetchData();
    setShowCreateModal(false);
  };

  const handleUpdate = async (data: CreateNodeGroupData) => {
    const token = getToken();
    if (!token || !editingNodeGroup) throw new Error(tc('unexpectedError'));
    await nodeGroupApi.update(token, editingNodeGroup.id, data);
    await fetchData();
    setEditingNodeGroup(null);
  };

  const handleDelete = async (nodeGroup: NodeGroup) => {
    if (!confirm(t('confirmDelete', { name: nodeGroup.name }))) return;
    const token = getToken();
    if (!token) return;
    try {
      await nodeGroupApi.delete(token, nodeGroup.id);
      await fetchData();
    } catch (err) {
      if (err instanceof ApiError) alert(err.message);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);

    if (!over || active.id === over.id) return;

    const oldIndex = nodeGroups.findIndex((g) => g.id === active.id);
    const newIndex = nodeGroups.findIndex((g) => g.id === over.id);

    if (oldIndex === -1 || newIndex === -1) return;

    // Optimistic update
    const newOrder = arrayMove(nodeGroups, oldIndex, newIndex);
    // Update positions based on new order
    const updatedGroups = newOrder.map((group, index) => ({
      ...group,
      position: index,
    }));
    setNodeGroups(updatedGroups);

    // Save to backend
    const token = getToken();
    if (!token) return;

    setIsSaving(true);
    setSaveMessage(null);

    try {
      // Reverse IDs before sending: the page displays descending (highest position at top),
      // but the backend assigns position = array index (ascending). Reversing ensures
      // the visual-top item gets the highest position and stays at top after reload.
      const nodeGroupIds = [...newOrder].reverse().map((g) => g.id);
      await nodeGroupApi.reorder(token, nodeGroupIds);
      setSaveMessage({ type: 'success', text: t('orderSaved') });
      // Clear success message after 2 seconds
      setTimeout(() => setSaveMessage(null), 2000);
    } catch (err) {
      // Revert on error
      await fetchData();
      setSaveMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : tk('reorderFailed'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const activeGroup = activeId ? nodeGroups.find((g) => g.id === activeId) : null;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <div className="flex items-center gap-3">
            {saveMessage && (
              <span
                className={`text-sm font-medium ${
                  saveMessage.type === 'success' ? 'text-green-600' : 'text-red-600'
                }`}
              >
                {saveMessage.text}
              </span>
            )}
            {isSaving && (
              <span className="text-sm text-gray-500 flex items-center gap-2">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
                {tc('saving')}
              </span>
            )}
            <Button onClick={() => setShowCreateModal(true)}>
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              {t('new')}
            </Button>
          </div>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">{error}</div>
      )}

      {nodeGroups.length === 0 ? (
        <Card>
          <EmptyState
            icon={
              <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                />
              </svg>
            }
            title={t('emptyTitle')}
            description={t('emptyText')}
            action={<Button onClick={() => setShowCreateModal(true)}>{t('create')}</Button>}
          />
        </Card>
      ) : (
        <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-gray-600">
              {t('count', { count: nodeGroups.length })}
            </p>
            <p className="text-xs text-gray-500 flex items-center gap-1">
              <DragHandleIcon className="w-4 h-4" />
              {tk('dragToReorder')}
            </p>
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <SortableContext items={nodeGroups.map((g) => g.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {nodeGroups.map((group) => (
                  <SortableNodeGroupItem
                    key={group.id}
                    group={group}
                    onEdit={setEditingNodeGroup}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
            </SortableContext>

            <DragOverlay>
              {activeGroup ? <DragOverlayItem group={activeGroup} /> : null}
            </DragOverlay>
          </DndContext>
        </div>
      )}

      <Modal isOpen={showCreateModal} onClose={() => setShowCreateModal(false)} title={t('create')}>
        <NodeGroupForm onSubmit={handleCreate} onCancel={() => setShowCreateModal(false)} />
      </Modal>

      <Modal isOpen={!!editingNodeGroup} onClose={() => setEditingNodeGroup(null)} title={t('edit')}>
        {editingNodeGroup && (
          <NodeGroupForm
            nodeGroup={editingNodeGroup}
            onSubmit={handleUpdate}
            onCancel={() => setEditingNodeGroup(null)}
          />
        )}
      </Modal>
    </div>
  );
}

function NodeGroupForm({
  nodeGroup,
  onSubmit,
  onCancel,
}: {
  nodeGroup?: NodeGroup | null;
  onSubmit: (data: CreateNodeGroupData) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations('nodeGroups');
  const tk = useTranslations('catalog');
  const tc = useTranslations('common');
  const [formData, setFormData] = useState({
    name: nodeGroup?.name || '',
    iconUrl: nodeGroup?.iconUrl || '',
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      await onSubmit({ name: formData.name, iconUrl: formData.iconUrl || undefined });
    } catch (err) {
      setError(err instanceof Error ? err.message : tc('unexpectedError'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{error}</div>
      )}

      <div>
        <label htmlFor="node-groups-name" className="block text-sm font-medium text-gray-700 mb-1">{tk('nameRequired')}</label>
        <input id="node-groups-name"
          type="text"
          required
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          placeholder={t('namePlaceholder')}
        />
      </div>

      <div>
        <label htmlFor="node-groups-icon-url-optional" className="block text-sm font-medium text-gray-700 mb-1">
          {t('iconUrl')} <span className="text-gray-500">{tk('optional')}</span>
        </label>
        <input id="node-groups-icon-url-optional"
          type="url"
          value={formData.iconUrl}
          onChange={(e) => setFormData({ ...formData, iconUrl: e.target.value })}
          className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          placeholder="https://..."
        />
        {formData.iconUrl && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-gray-500">{t('preview')}</span>
            <div className="w-8 h-8 rounded bg-gray-100 flex items-center justify-center overflow-hidden">
              <img
                src={formData.iconUrl}
                alt={t('previewAlt')}
                className="w-6 h-6 object-contain"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {tc('cancel')}
        </Button>
        <Button type="submit" isLoading={isLoading}>
          {nodeGroup ? tk('update') : tk('create')}
        </Button>
      </div>
    </form>
  );
}
