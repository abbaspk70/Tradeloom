'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import {
  entityApi,
  entityAttributeApi,
  entityAttributeValueApi,
  entityTypeApi,
  entityVariantApi,
  ApiError,
} from '@/lib/api';
import { PageHeader, Card, Button, EmptyState, Modal } from '@/components/ui';
import { EntityTreeView, EntityDetails, EntityForm, EntityAttributeManager } from '@/components/entities';
import { ImportExportDrawer } from '@/components/import-export/ImportExportDrawer';
import type { ColumnDef, ImportResult } from '@/components/import-export/ImportExportDrawer';
import { generateCSV, downloadCSV } from '@/lib/csv';
import type { EntityTreeNode, Entity, EntityAttribute, EntityAttributeValue, EntityType, EntityVariant } from '@/types';

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

const ENTITY_IMPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', aliases: ['slug'], group: 'Basic' },
  { key: 'image', label: 'Image', aliases: ['image', 'imageurl'], group: 'Basic' },
  { key: 'parentName', label: 'Parent', aliases: ['parent', 'parentname', 'parent_name'], group: 'Basic' },
  { key: 'entityType', label: 'Entity Type', aliases: ['entitytype', 'entity_type', 'type'], group: 'Basic' },
  { key: 'variants', label: 'Variants', aliases: ['variants'], group: 'Basic' },
  // attr:* columns are discovered dynamically from the CSV header
];

const ENTITY_IMPORT_TEMPLATE_ROWS: Record<string, string>[] = [
  {
    name: 'Example Entity',
    slug: 'example-entity',
    image: 'https://example.com/image.png',
    parentName: '',
    entityType: 'device',
    variants: '',
  },
  {
    name: 'Child Entity',
    slug: 'child-entity',
    image: '',
    parentName: 'Example Entity',
    entityType: 'brand',
    variants: '128GB, 256GB',
  },
];

const ENTITY_EXPORT_BASE_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic', defaultSelected: true },
  { key: 'parent', label: 'Parent', group: 'Basic', defaultSelected: true },
  { key: 'entityType', label: 'Entity Type', group: 'Basic', defaultSelected: true },
  { key: 'variants', label: 'Variants', group: 'Basic', defaultSelected: true },
  { key: 'image', label: 'Image', group: 'Basic', defaultSelected: false },
];

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function EntitiesPage() {
  const { getToken } = useAuth();
  const [treeData, setTreeData] = useState<EntityTreeNode[]>([]);
  const [selectedEntity, setSelectedEntity] = useState<EntityTreeNode | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [entityTypes, setEntityTypes] = useState<EntityType[]>([]);
  const [entityVariants, setEntityVariants] = useState<EntityVariant[]>([]);
  const [entityAttributes, setEntityAttributes] = useState<EntityAttribute[]>([]);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingEntity, setEditingEntity] = useState<EntityTreeNode | null>(null);
  const [parentIdForCreate, setParentIdForCreate] = useState<string | null>(null);
  const [managingAttributesFor, setManagingAttributesFor] = useState<Entity | null>(null);

  // Import/Export drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'import' | 'export'>('import');

  // Selection mode — independent of the drawer so users can check items before opening export
  const [isExportSelecting, setIsExportSelecting] = useState(false);
  const [selectedForExport, setSelectedForExport] = useState<Set<string>>(new Set());

  const handleDrawerClose = () => {
    setDrawerOpen(false);
    setIsExportSelecting(false);
    setSelectedForExport(new Set());
  };

  const openDrawer = (tab: 'import' | 'export') => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const toggleExportSelectMode = () => {
    if (isExportSelecting) {
      setIsExportSelecting(false);
      setSelectedForExport(new Set());
    } else {
      setIsExportSelecting(true);
    }
  };

  // ---------------------------------------------------------------------------
  // Data fetching
  // ---------------------------------------------------------------------------

  const fetchTree = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    try {
      const data = await entityApi.getTree(token);
      setTreeData(data);
      if (selectedEntity) {
        const findEntity = (nodes: EntityTreeNode[]): EntityTreeNode | null => {
          for (const node of nodes) {
            if (node.id === selectedEntity.id) return node;
            if (node.children) {
              const found = findEntity(node.children);
              if (found) return found;
            }
          }
          return null;
        };
        setSelectedEntity(findEntity(data));
      }
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [getToken, selectedEntity]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    Promise.all([
      entityTypeApi.getAll(token).then(setEntityTypes).catch(() => {}),
      entityVariantApi.getAll(token).then(setEntityVariants).catch(() => {}),
      entityAttributeApi.getAll(token).then(setEntityAttributes).catch(() => {}),
    ]);
    fetchTree();
  }, []);

  // ---------------------------------------------------------------------------
  // Tree helpers
  // ---------------------------------------------------------------------------

  const flattenTree = (nodes: EntityTreeNode[]): EntityTreeNode[] => {
    const result: EntityTreeNode[] = [];
    for (const node of nodes) {
      result.push(node);
      if (node.children?.length) result.push(...flattenTree(node.children));
    }
    return result;
  };

  const findEntityInTree = (id: string, nodes: EntityTreeNode[]): EntityTreeNode | null => {
    for (const node of nodes) {
      if (node.id === id) return node;
      if (node.children?.length) {
        const found = findEntityInTree(id, node.children);
        if (found) return found;
      }
    }
    return null;
  };

  // ---------------------------------------------------------------------------
  // CRUD handlers
  // ---------------------------------------------------------------------------

  const handleCreate = async (data: {
    name: string;
    slug?: string;
    image?: string;
    parentId?: string | null;
    entityTypeId?: string | null;
    variantIds?: string[];
  }) => {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');
    const created = await entityApi.create(token, {
      name: data.name,
      slug: data.slug,
      image: data.image,
      parentId: data.parentId || undefined,
      entityTypeId: data.entityTypeId || undefined,
    });
    if (data.variantIds?.length) {
      await entityApi.setVariants(token, created.id, data.variantIds);
    }
    await fetchTree();
    setShowCreateModal(false);
    setParentIdForCreate(null);
  };

  const handleUpdate = async (data: {
    name: string;
    slug?: string;
    image?: string;
    parentId?: string | null;
    entityTypeId?: string | null;
    variantIds?: string[];
  }) => {
    const token = getToken();
    if (!token || !editingEntity) throw new Error('Not authenticated');
    await entityApi.update(token, editingEntity.id, {
      name: data.name,
      slug: data.slug,
      image: data.image,
      parentId: data.parentId,
      entityTypeId: data.entityTypeId,
    });
    if (data.variantIds !== undefined) {
      await entityApi.setVariants(token, editingEntity.id, data.variantIds);
    }
    await fetchTree();
    setEditingEntity(null);
  };

  const handleDelete = async (entity: EntityTreeNode) => {
    if (!confirm(`Are you sure you want to delete "${entity.name}"? This will also delete all children.`)) return;
    const token = getToken();
    if (!token) return;
    try {
      await entityApi.delete(token, entity.id);
      if (selectedEntity?.id === entity.id) setSelectedEntity(null);
      await fetchTree();
    } catch (err) {
      if (err instanceof ApiError) alert(err.message);
    }
  };

  const handleAddChild = (parentId: string) => {
    setParentIdForCreate(parentId);
    setShowCreateModal(true);
  };

  const handleReorder = async (
    entityId: string,
    targetParentId: string | null,
    newPosition: number,
    siblingIds: string[],
  ) => {
    const token = getToken();
    if (!token) return;
    try {
      await entityApi.reorder(token, siblingIds, targetParentId || undefined);
      const entity = findEntityInTree(entityId, treeData);
      if (entity && entity.parentId !== targetParentId) {
        await entityApi.update(token, entityId, { parentId: targetParentId });
      }
      await fetchTree();
    } catch (err) {
      if (err instanceof ApiError) alert(`Failed to reorder: ${err.message}`);
    }
  };

  // ---------------------------------------------------------------------------
  // Import / Export handlers
  // ---------------------------------------------------------------------------

  const handleImport = useCallback(
    async (token: string, rows: Record<string, string>[]): Promise<ImportResult> => {
      const parsedEntities = rows.map(row => {
        const attributes: Record<string, string> = {};
        for (const [key, value] of Object.entries(row)) {
          if (key.startsWith('attr:')) {
            attributes[key.substring(5)] = value;
          }
        }
        return {
          name: row.name,
          slug: row.slug,
          image: row.image,
          parentName: row.parentName,
          entityType: row.entityType,
          variants: row.variants,
          attributes: Object.keys(attributes).length > 0 ? attributes : undefined,
        };
      });
      const result = await entityApi.bulkImport(token, parsedEntities);
      return {
        created: result.created,
        updated: result.updated,
        errors: result.errors,
      };
    },
    [],
  );

  // Shows a background-image processing notice if imported rows contain external images
  const importResultExtra = useCallback((parsedRows: Record<string, string>[]) => {
    const count = parsedRows.filter(
      r => r.image && !r.image.includes('cloudinary.com') && !r.image.includes('res.cloudinary'),
    ).length;
    if (count === 0) return null;
    return (
      <div className="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded-lg text-sm flex items-start gap-2">
        <svg className="w-5 h-5 shrink-0 mt-0.5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
        <div>
          <p className="font-medium">Images processing in background</p>
          <p className="text-xs mt-1">
            {count} image{count > 1 ? 's are' : ' is'} being uploaded to the cloud. This may take a
            few minutes.
          </p>
        </div>
      </div>
    );
  }, []);

  // Build the export column list (base columns + dynamic attribute columns)
  const exportColumns: ColumnDef[] = useMemo(() => [
    ...ENTITY_EXPORT_BASE_COLUMNS,
    ...entityAttributes.map(attr => ({
      key: `attr:${attr.key}`,
      label: attr.name || attr.key,
      group: 'Attributes',
      defaultSelected: true,
    })),
  ], [entityAttributes]);

  const handleExport = useCallback(
    async (token: string, selectedColumnKeys: string[], scope: 'all' | 'selected') => {
      const flat = flattenTree(treeData);
      const entitiesToExport =
        scope === 'selected'
          ? flat.filter(e => selectedForExport.has(e.id))
          : flat;

      if (entitiesToExport.length === 0) return;

      const entityTypeMap = new Map(entityTypes.map(et => [et.id, et.key]));
      const nameMap = new Map(flat.map(e => [e.id, e.name]));

      // Fetch attribute values for all entities being exported
      const entityAttrMap = new Map<string, EntityAttributeValue[]>();
      for (const entity of entitiesToExport) {
        try {
          const values = await entityAttributeValueApi.getAll(token, entity.id);
          entityAttrMap.set(entity.id, values);
        } catch {
          entityAttrMap.set(entity.id, []);
        }
      }

      const headers = selectedColumnKeys.map(key => {
        const col = exportColumns.find(c => c.key === key);
        return col?.label ?? key;
      });

      const rows = entitiesToExport.map(entity => {
        const entityValues = entityAttrMap.get(entity.id) ?? [];
        const attrValueMap = new Map<string, string>();
        for (const eav of entityValues) {
          const k = eav.attributeValue.attribute.key;
          const existing = attrValueMap.get(k);
          attrValueMap.set(k, existing ? `${existing}, ${eav.attributeValue.label}` : eav.attributeValue.label);
        }

        return selectedColumnKeys.map(key => {
          switch (key) {
            case 'name': return entity.name;
            case 'slug': return entity.slug;
            case 'parent': return entity.parentId ? nameMap.get(entity.parentId) ?? '' : '';
            case 'image': return entity.image ?? '';
            case 'entityType': return entity.entityTypeId ? entityTypeMap.get(entity.entityTypeId) ?? '' : '';
            case 'variants': return (entity.variants ?? []).map(v => v.name).join(', ');
            default:
              if (key.startsWith('attr:')) return attrValueMap.get(key.substring(5)) ?? '';
              return '';
          }
        });
      });

      downloadCSV(
        generateCSV(headers, rows),
        `entities-export-${new Date().toISOString().split('T')[0]}.csv`,
      );
    },
    [treeData, entityTypes, exportColumns, selectedForExport],
  );

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (managingAttributesFor) {
    return (
      <EntityAttributeManager
        entity={managingAttributesFor}
        onBack={() => setManagingAttributesFor(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Entities"
        description="Manage your hierarchical entities with tree structure"
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => openDrawer('export')}>
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Export
            </Button>
            <Button variant="secondary" onClick={() => openDrawer('import')}>
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              Import
            </Button>
            <Button onClick={() => { setParentIdForCreate(null); setShowCreateModal(true); }}>
              <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              New Entity
            </Button>
          </div>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {treeData.length === 0 ? (
        <Card>
          <EmptyState
            icon={
              <svg className="w-12 h-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
            }
            title="No entities yet"
            description="Get started by creating your first entity"
            action={<Button onClick={() => setShowCreateModal(true)}>Create Entity</Button>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Tree View Panel */}
          <Card padding="sm" className="lg:col-span-1 max-h-[calc(100vh-200px)] overflow-y-auto">
            <div className="p-3 border-b border-gray-200 mb-2 flex items-center justify-between">
              <h3 className="text-sm font-medium text-gray-900">Entity Tree</h3>
              <div className="flex items-center gap-2">
                {isExportSelecting && selectedForExport.size > 0 && (
                  <button
                    type="button"
                    onClick={() => openDrawer('export')}
                    className="text-xs bg-blue-600 text-white px-2 py-1 rounded-md hover:bg-blue-700"
                  >
                    Export {selectedForExport.size}
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleExportSelectMode}
                  className={`text-xs px-2 py-1 rounded-md border transition-colors ${
                    isExportSelecting
                      ? 'bg-gray-100 border-gray-300 text-gray-700'
                      : 'border-gray-200 text-gray-500 hover:border-gray-300 hover:text-gray-700'
                  }`}
                >
                  {isExportSelecting ? 'Cancel' : 'Select'}
                </button>
              </div>
            </div>
            <EntityTreeView
              nodes={treeData}
              selectedId={selectedEntity?.id}
              onSelect={setSelectedEntity}
              onEdit={setEditingEntity}
              onDelete={handleDelete}
              onAddChild={handleAddChild}
              onReorder={isExportSelecting ? undefined : handleReorder}
              selectable={isExportSelecting}
              selectedIds={selectedForExport}
              onSelectionChange={setSelectedForExport}
            />
          </Card>

          {/* Details Panel */}
          <Card className="lg:col-span-2">
            {selectedEntity ? (
              <EntityDetails
                entity={selectedEntity}
                onEdit={() => setEditingEntity(selectedEntity)}
                onDelete={() => handleDelete(selectedEntity)}
                onAddChild={() => handleAddChild(selectedEntity.id)}
                onManageAttributes={() => setManagingAttributesFor(selectedEntity)}
              />
            ) : (
              <div className="flex items-center justify-center h-64 text-gray-500">
                <div className="text-center">
                  <svg className="mx-auto h-12 w-12 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <p className="mt-2 text-sm">Select an entity to view details</p>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Create Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => { setShowCreateModal(false); setParentIdForCreate(null); }}
        title="Create Entity"
        size="xl"
      >
        <EntityForm
          parentId={parentIdForCreate}
          entityTypes={entityTypes}
          entityVariants={entityVariants}
          onSubmit={handleCreate}
          onCancel={() => { setShowCreateModal(false); setParentIdForCreate(null); }}
        />
      </Modal>

      {/* Edit Modal */}
      <Modal
        isOpen={!!editingEntity}
        onClose={() => setEditingEntity(null)}
        title="Edit Entity"
        size="xl"
      >
        {editingEntity && (
          <EntityForm
            entity={editingEntity}
            entityTypes={entityTypes}
            entityVariants={entityVariants}
            onSubmit={handleUpdate}
            onCancel={() => setEditingEntity(null)}
          />
        )}
      </Modal>

      {/* Import / Export Drawer */}
      <ImportExportDrawer
        isOpen={drawerOpen}
        defaultTab={drawerTab}
        onClose={handleDrawerClose}
        onImportSuccess={() => { fetchTree(); handleDrawerClose(); }}
        getToken={getToken}
        domainLabel="Entity"
        importColumns={ENTITY_IMPORT_COLUMNS}
        templateRows={ENTITY_IMPORT_TEMPLATE_ROWS}
        onImport={handleImport}
        importResultExtra={importResultExtra}
        exportColumns={exportColumns}
        onExport={handleExport}
        preSelectedIds={selectedForExport}
      />
    </div>
  );
}
