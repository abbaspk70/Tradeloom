'use client';

import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { businessProfileApi, nodeApi, nodeGroupApi, entityApi, nodeTypeApi, ApiError } from '@/lib/api';
import { PageHeader, Card, Button, EmptyState, Modal } from '@/components/ui';
import { NodeTreeView, NodeDetails, NodeForm } from '@/components/nodes';
import { ImportExportDrawer } from '@/components/import-export/ImportExportDrawer';
import { spreadsheetRows } from '@/components/import-export/parse-csv-file';
import type { ColumnDef, ImportResult } from '@/components/import-export/ImportExportDrawer';
import { generateCSV, downloadCSV } from '@/lib/csv';
import type { Node, NodeTreeNode, Entity, NodeGroup, NodeType, CreateNodeData } from '@/types';
import { findInTree, flattenTree } from '@/lib/tree';
import { confirmDeleteWithImpact } from '@/lib/delete-confirm';

// ---------------------------------------------------------------------------
// Column definitions
// ---------------------------------------------------------------------------

const NODE_IMPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic' },
  { key: 'parentName', label: 'Parent', aliases: ['parent', 'parentname', 'parent_name'], group: 'Basic' },
  { key: 'entityName', label: 'Entity', aliases: ['entity', 'entityname', 'entity_name'], group: 'Basic' },
  { key: 'nodeGroupName', label: 'Node Group', aliases: ['nodegroup', 'nodegroupname', 'group'], group: 'Basic' },
  { key: 'nodeTypeName', label: 'Node Type', aliases: ['nodetype', 'nodetypename', 'type'], group: 'Basic' },
  { key: 'isActive', label: 'Is Active', aliases: ['isactive', 'active'], group: 'Flags' },
  { key: 'isMenuItem', label: 'Is Menu Item', aliases: ['ismenuitem', 'menuitem', 'menu'], group: 'Flags' },
  { key: 'isPrimary', label: 'Is Primary', aliases: ['isprimary', 'primary'], group: 'Flags' },
  { key: 'title', label: 'Title', group: 'Content' },
  { key: 'shortDescription', label: 'Short Description', aliases: ['shortdescription', 'short_description'], group: 'Content' },
  { key: 'descriptionHtml', label: 'Description HTML', aliases: ['descriptionhtml', 'description'], group: 'Content' },
  { key: 'seoTitle', label: 'SEO Title', aliases: ['seotitle', 'seo_title'], group: 'SEO' },
  { key: 'seoDescription', label: 'SEO Description', aliases: ['seodescription', 'seo_description'], group: 'SEO' },
  { key: 'imageAltText', label: 'Image Alt Text', aliases: ['imagealttext', 'imagealt', 'alttext', 'image_alt_text'], group: 'Media' },
  { key: 'image', label: 'Image', aliases: ['image', 'imageurl'], group: 'Media' },
];

const NODE_EXPORT_COLUMNS: ColumnDef[] = [
  { key: 'name', label: 'Name', required: true, group: 'Basic' },
  { key: 'slug', label: 'Slug', group: 'Basic', defaultSelected: true },
  { key: 'parent', label: 'Parent', group: 'Basic', defaultSelected: true },
  { key: 'entity', label: 'Entity', group: 'Basic', defaultSelected: true },
  { key: 'nodeGroup', label: 'Node Group', group: 'Basic', defaultSelected: true },
  { key: 'nodeType', label: 'Node Type', group: 'Basic', defaultSelected: true },
  { key: 'isActive', label: 'Is Active', group: 'Flags', defaultSelected: true },
  { key: 'isMenuItem', label: 'Is Menu Item', group: 'Flags', defaultSelected: false },
  { key: 'isPrimary', label: 'Is Primary', group: 'Flags', defaultSelected: false },
  { key: 'title', label: 'Title', group: 'Content', defaultSelected: true },
  { key: 'shortDescription', label: 'Short Description', group: 'Content', defaultSelected: false },
  { key: 'descriptionHtml', label: 'Description HTML', group: 'Content', defaultSelected: false },
  { key: 'seoTitle', label: 'SEO Title', group: 'SEO', defaultSelected: false },
  { key: 'seoDescription', label: 'SEO Description', group: 'SEO', defaultSelected: false },
  { key: 'imageAltText', label: 'Image Alt Text', group: 'Media', defaultSelected: false },
  { key: 'image', label: 'Image', group: 'Media', defaultSelected: false },
];

const NODE_IMPORT_TEMPLATE_ROWS: Record<string, string>[] = [
  {
    name: 'Example Node',
    slug: 'example-node',
    parentName: '',
    entityName: '',
    nodeGroupName: 'My Group',
    nodeTypeName: 'Content Page',
    isActive: 'true',
    isMenuItem: 'false',
    isPrimary: 'false',
    title: 'Example Title',
    shortDescription: 'Short description',
    descriptionHtml: '<p>Full HTML description</p>',
    seoTitle: 'SEO Title',
    seoDescription: 'Meta description for search engines',
    imageAltText: 'Alt text for image',
    image: 'https://example.com/img.png',
  },
  {
    name: 'Child Node',
    slug: 'child-node',
    parentName: 'Example Node',
    entityName: 'My Entity',
    nodeGroupName: 'My Group',
    nodeTypeName: 'FAQ',
    isActive: 'true',
    isMenuItem: 'true',
    isPrimary: 'false',
    title: 'Child Title',
    shortDescription: 'Another description',
    descriptionHtml: '',
    seoTitle: '',
    seoDescription: '',
    imageAltText: '',
    image: '',
  },
];

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default function NodesPage() {
  const { getToken } = useAuth();
  const [treeData, setTreeData] = useState<NodeTreeNode[]>([]);
  // The selected node's entity, looked up by id (entities are never all loaded)
  const [selectedEntity, setSelectedEntity] = useState<Entity | null>(null);
  const [nodeGroups, setNodeGroups] = useState<NodeGroup[]>([]);
  const [nodeTypes, setNodeTypes] = useState<NodeType[]>([]);
  const [selectedNode, setSelectedNode] = useState<NodeTreeNode | null>(null);
  // The tree carries only what it shows; details and the edit form load the whole node
  const [selectedNodeData, setSelectedNodeData] = useState<Node | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingNode, setEditingNode] = useState<Node | null>(null);
  const [parentIdForCreate, setParentIdForCreate] = useState<string | null>(null);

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

  const loadData = useCallback(
    (token: string) =>
      Promise.all([nodeApi.getTree(token), nodeGroupApi.getAll(token), nodeTypeApi.getAll(token)])
        .then(([nodesData, nodeGroupsData, nodeTypesData]) => {
          setTreeData(nodesData);
          setNodeGroups(nodeGroupsData);
          setNodeTypes(nodeTypesData);
          // Refresh the selected node from the new tree (null if it is gone)
          setSelectedNode((prev) => (prev ? findInTree(prev.id, nodesData) : null));
        })
        .catch((err: unknown) => {
          if (err instanceof ApiError) setError(err.message);
        })
        .finally(() => setIsLoading(false)),
    [],
  );

  const fetchData = useCallback(async () => {
    const token = getToken();
    if (token) await loadData(token);
  }, [getToken, loadData]);

  useEffect(() => {
    const token = getToken();
    if (token) loadData(token);
  }, [getToken, loadData]);

  // ---------------------------------------------------------------------------
  // Tree helpers
  // ---------------------------------------------------------------------------


  // ---------------------------------------------------------------------------
  // CRUD handlers
  // ---------------------------------------------------------------------------

  const handleCreate = async (data: CreateNodeData) => {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');
    await nodeApi.create(token, { ...data, parentId: data.parentId || parentIdForCreate || undefined });
    await fetchData();
    setShowCreateModal(false);
    setParentIdForCreate(null);
  };

  const handleUpdate = async (data: CreateNodeData) => {
    const token = getToken();
    if (!token || !editingNode) throw new Error('Not authenticated');
    await nodeApi.update(token, editingNode.id, data);
    await fetchData();
    setEditingNode(null);
  };

  const handleDelete = async (node: NodeTreeNode) => {
    const token = getToken();
    if (!token) return;
    try {
      const confirmed = confirmDeleteWithImpact(node.name, await nodeApi.deleteImpact(token, node.id));
      if (!confirmed) return;
      await nodeApi.delete(token, node.id, confirmed);
      if (selectedNode?.id === node.id) setSelectedNode(null);
      await fetchData();
    } catch (err) {
      if (err instanceof ApiError) alert(err.message);
    }
  };

  const handleAddChild = (parentId: string) => {
    setParentIdForCreate(parentId);
    setShowCreateModal(true);
  };

  const handleReorder = async (
    nodeId: string,
    targetParentId: string | null,
    newPosition: number,
    siblingIds: string[],
  ) => {
    const token = getToken();
    if (!token) return;
    try {
      await nodeApi.reorder(token, siblingIds, targetParentId || undefined);
      await fetchData();
    } catch (err) {
      if (err instanceof ApiError) alert(`Failed to reorder: ${err.message}`);
    }
  };

  // Reloads after every tree load too (a new tree item), so details follow an edit
  useEffect(() => {
    if (!selectedNode) return;
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    nodeApi
      .getOne(token, selectedNode.id)
      .then((node) => {
        if (!cancelled) setSelectedNodeData(node);
      })
      .catch((err: unknown) => {
        if (!cancelled && err instanceof ApiError) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, selectedNode]);

  const openEdit = async (node: NodeTreeNode) => {
    const token = getToken();
    if (!token) return;
    try {
      setEditingNode(await nodeApi.getOne(token, node.id));
    } catch (err) {
      if (err instanceof ApiError) alert(err.message);
    }
  };

  const selectedEntityId = selectedNode?.entityId ?? null;
  useEffect(() => {
    if (!selectedEntityId || selectedEntity?.id === selectedEntityId) return;
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    entityApi
      .getPage(token, { ids: [selectedEntityId], limit: 1 })
      .then((result) => {
        if (!cancelled) setSelectedEntity(result.data[0] ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [getToken, selectedEntityId, selectedEntity]);
  const getNodeGroup = (nodeGroupId: string | null) =>
    nodeGroupId ? nodeGroups.find(ng => ng.id === nodeGroupId) : null;

  // ---------------------------------------------------------------------------
  // Import / Export handlers
  // ---------------------------------------------------------------------------

  const handleImport = useCallback(
    async (token: string, rows: Record<string, string>[]): Promise<ImportResult> => {
      const parseBool = (v: string | undefined): boolean | undefined => {
        if (!v) return undefined;
        const lower = v.trim().toLowerCase();
        if (lower === 'true' || lower === '1' || lower === 'yes') return true;
        if (lower === 'false' || lower === '0' || lower === 'no') return false;
        return undefined;
      };
      const parsedNodes = rows.map(row => ({
        name: row.name,
        slug: row.slug,
        parentName: row.parentName,
        entityName: row.entityName,
        nodeGroupName: row.nodeGroupName,
        nodeTypeName: row.nodeTypeName,
        isActive: parseBool(row.isActive),
        isMenuItem: parseBool(row.isMenuItem),
        isPrimary: parseBool(row.isPrimary),
        title: row.title,
        shortDescription: row.shortDescription,
        descriptionHtml: row.descriptionHtml,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        imageAltText: row.imageAltText,
        image: row.image,
      }));
      const result = await nodeApi.bulkImport(token, parsedNodes);
      return {
        created: result.created,
        updated: result.updated,
        errors: spreadsheetRows(result.errors),
      };
    },
    [],
  );

  const handleExport = useCallback(
    async (token: string, selectedColumnKeys: string[], scope: 'all' | 'selected') => {
      const flat = flattenTree(treeData);
      const nodesToExport =
        scope === 'selected' ? flat.filter(n => selectedForExport.has(n.id)) : flat;

      if (nodesToExport.length === 0) return;

      const nameMap = new Map(flat.map(n => [n.id, n.name]));
      // The tree has no content columns: export reads the whole nodes, in tree order
      const nodesById = new Map((await nodeApi.getAllPages(token)).map(n => [n.id, n]));
      // Export resolves every node's entity, so it fetches all entities page by page
      const entitiesById = new Map((await entityApi.getAllPages(token)).map(e => [e.id, e]));

      const headers = selectedColumnKeys.map(key => {
        const col = NODE_EXPORT_COLUMNS.find(c => c.key === key);
        return col?.label ?? key;
      });

      const rows = nodesToExport.flatMap(item => nodesById.get(item.id) ?? []).map(node => {
        const entity = node.entityId ? entitiesById.get(node.entityId) : null;
        const nodeGroup = node.nodeGroupId ? nodeGroups.find(ng => ng.id === node.nodeGroupId) : null;
        const nodeType = node.nodeTypeId ? nodeTypes.find(nt => nt.id === node.nodeTypeId) : null;

        return selectedColumnKeys.map(key => {
          switch (key) {
            case 'name': return node.name;
            case 'slug': return node.slug;
            case 'parent': return node.parentId ? nameMap.get(node.parentId) ?? '' : '';
            case 'entity': return entity?.name ?? '';
            case 'nodeGroup': return nodeGroup?.name ?? '';
            case 'nodeType': return nodeType?.label ?? '';
            case 'isActive': return node.isActive ? 'true' : 'false';
            case 'isMenuItem': return node.isMenuItem ? 'true' : 'false';
            case 'isPrimary': return node.isPrimary ? 'true' : 'false';
            case 'title': return node.title ?? '';
            case 'shortDescription': return node.shortDescription ?? '';
            case 'descriptionHtml': return node.descriptionHtml ?? '';
            case 'seoTitle': return node.seoTitle ?? '';
            case 'seoDescription': return node.seoDescription ?? '';
            case 'imageAltText': return node.imageAltText ?? '';
            case 'image': return node.image ?? '';
            default: return '';
          }
        });
      });

      downloadCSV(
        generateCSV(headers, rows, await businessProfileApi.csvSeparator(token)),
        `nodes-export-${new Date().toISOString().split('T')[0]}.csv`,
      );
    },
    [treeData, nodeGroups, nodeTypes, selectedForExport],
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nodes"
        description="Manage content nodes with hierarchical structure"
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
              New Node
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
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            }
            title="No nodes yet"
            description="Get started by creating your first node"
            action={<Button onClick={() => setShowCreateModal(true)}>Create Node</Button>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card padding="sm" className="lg:col-span-1 max-h-[calc(100vh-200px)] overflow-y-auto">
            <div className="p-3 border-b border-gray-200 mb-2 flex items-center justify-between">
              <h3 className="text-sm font-medium text-gray-900">Node Tree</h3>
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
            <NodeTreeView
              nodes={treeData}
              selectedId={selectedNode?.id}
              onSelect={setSelectedNode}
              onEdit={(node) => void openEdit(node)}
              onDelete={handleDelete}
              onAddChild={handleAddChild}
              onReorder={isExportSelecting ? undefined : handleReorder}
              selectable={isExportSelecting}
              selectedIds={selectedForExport}
              onSelectionChange={setSelectedForExport}
            />
          </Card>
          <Card className="lg:col-span-2">
            {selectedNode && selectedNodeData?.id === selectedNode.id ? (
              <NodeDetails
                node={selectedNodeData}
                childCount={selectedNode.children.length}
                entity={selectedEntityId && selectedEntity?.id === selectedEntityId ? selectedEntity : null}
                nodeGroup={getNodeGroup(selectedNode.nodeGroupId)}
                onEdit={() => setEditingNode(selectedNodeData)}
                onDelete={() => handleDelete(selectedNode)}
                onAddChild={() => handleAddChild(selectedNode.id)}
              />
            ) : selectedNode ? (
              <div className="flex items-center justify-center h-64">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
              </div>
            ) : (
              <div className="flex items-center justify-center h-64 text-gray-500">
                <div className="text-center">
                  <svg className="mx-auto h-12 w-12 text-gray-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="mt-2 text-sm">Select a node to view details</p>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal
        isOpen={showCreateModal}
        onClose={() => { setShowCreateModal(false); setParentIdForCreate(null); }}
        title="Create Node"
        size="3xl"
      >
        <NodeForm
          parentId={parentIdForCreate}
          nodeGroups={nodeGroups}
          nodeTypes={nodeTypes}
          onSubmit={handleCreate}
          onCancel={() => { setShowCreateModal(false); setParentIdForCreate(null); }}
        />
      </Modal>

      <Modal
        isOpen={!!editingNode}
        onClose={() => setEditingNode(null)}
        title="Edit Node"
        size="3xl"
      >
        {editingNode && (
          <NodeForm
            node={editingNode}
            nodeGroups={nodeGroups}
            nodeTypes={nodeTypes}
            onSubmit={handleUpdate}
            onCancel={() => setEditingNode(null)}
          />
        )}
      </Modal>

      {/* Import / Export Drawer */}
      <ImportExportDrawer
        isOpen={drawerOpen}
        defaultTab={drawerTab}
        onClose={handleDrawerClose}
        onImportSuccess={fetchData}
        getToken={getToken}
        domainLabel="Node"
        importColumns={NODE_IMPORT_COLUMNS}
        templateRows={NODE_IMPORT_TEMPLATE_ROWS}
        onImport={handleImport}
        exportColumns={NODE_EXPORT_COLUMNS}
        onExport={handleExport}
        preSelectedIds={selectedForExport}
      />
    </div>
  );
}
