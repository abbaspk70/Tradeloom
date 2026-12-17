'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { entityAttributeValueApi, entityAttributeApi } from '@/lib/api';
import type { Entity, EntityAttributeValue, EntityAttribute } from '@/types';
import { PageHeader, Card, Button, Modal } from '@/components/ui';

interface EntityAttributeManagerProps {
  entity: Entity;
  onBack: () => void;
}

export function EntityAttributeManager({ entity, onBack }: EntityAttributeManagerProps) {
  const { getToken } = useAuth();
  const [entityAttributes, setEntityAttributes] = useState<EntityAttributeValue[]>([]);
  const [allAttributes, setAllAttributes] = useState<EntityAttribute[]>([]);
  // Loading until the data for this entity has answered
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const isLoading = loadedFor !== entity.id;
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedAttributeId, setSelectedAttributeId] = useState<string>('');
  const [selectedValueId, setSelectedValueId] = useState<string>('');

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const entityId = entity.id;
    // A slow answer for another entity must not overwrite this one
    let cancelled = false;
    Promise.all([entityAttributeValueApi.getAll(token, entityId), entityAttributeApi.getAll(token)])
      .then(([entityAttrsData, allAttrsData]) => {
        if (cancelled) return;
        setEntityAttributes(entityAttrsData);
        setAllAttributes(allAttrsData);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load data');
      })
      .finally(() => {
        if (!cancelled) setLoadedFor(entityId);
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, entity.id]);

  const handleAddAttribute = async () => {
    const token = getToken();
    if (!token || !selectedValueId) return;

    try {
      setIsSaving(true);
      const added = await entityAttributeValueApi.add(token, entity.id, selectedValueId);
      setEntityAttributes([...entityAttributes, added]);
      setShowAddModal(false);
      setSelectedAttributeId('');
      setSelectedValueId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add attribute');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveAttribute = async (attributeValueId: string) => {
    const token = getToken();
    if (!token) return;
    if (!confirm('Remove this attribute from the entity?')) return;
    try {
      await entityAttributeValueApi.remove(token, entity.id, attributeValueId);
      setEntityAttributes(entityAttributes.filter((a) => a.attributeValueId !== attributeValueId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove attribute');
    }
  };

  // Get the selected attribute's values
  const selectedAttribute = allAttributes.find((a) => a.id === selectedAttributeId);

  // Get already assigned attribute value IDs to filter them out
  const assignedValueIds = new Set(entityAttributes.map((a) => a.attributeValueId));
  // A one-value attribute the entity already has: its value is removed before another is added
  const heldAttributeIds = new Set(entityAttributes.map((a) => a.attributeValue.attribute.id));

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div></div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Attributes of "${entity.name}"`}
        description="Manage attribute values assigned to this entity"
        actions={
          <div className="flex gap-3">
            <Button variant="secondary" onClick={onBack}>← Back</Button>
            <Button onClick={() => setShowAddModal(true)}>Add Attribute</Button>
          </div>
        }
      />

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
          {error}
          <button onClick={() => setError(null)} className="ml-2 text-red-500 hover:text-red-700">×</button>
        </div>
      )}

      {/* Add Attribute Modal */}
      <Modal isOpen={showAddModal} onClose={() => { setShowAddModal(false); setSelectedAttributeId(''); setSelectedValueId(''); }} title="Add Attribute to Entity">
        <div className="space-y-4">
          {allAttributes.length === 0 ? (
            <p className="text-gray-500 text-center py-4">No attributes defined. Create entity attributes first.</p>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Attribute</label>
                <select
                  value={selectedAttributeId}
                  onChange={(e) => { setSelectedAttributeId(e.target.value); setSelectedValueId(''); }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">-- Select Attribute --</option>
                  {allAttributes.map((attr) => (
                    <option key={attr.id} value={attr.id} disabled={attr.singleValue && heldAttributeIds.has(attr.id)}>
                      {attr.name}{attr.unit ? ` (${attr.unit})` : ''}
                      {attr.singleValue && heldAttributeIds.has(attr.id) ? ' — one value: remove the current one first' : ''}
                    </option>
                  ))}
                </select>
              </div>
              {selectedAttribute && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Value</label>
                  <select
                    value={selectedValueId}
                    onChange={(e) => setSelectedValueId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">-- Select Value --</option>
                    {selectedAttribute.values?.filter((v) => !assignedValueIds.has(v.id)).map((val) => (
                      <option key={val.id} value={val.id}>{val.label}</option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="secondary" onClick={() => { setShowAddModal(false); setSelectedAttributeId(''); setSelectedValueId(''); }}>Cancel</Button>
            <Button onClick={handleAddAttribute} disabled={isSaving || !selectedValueId}>{isSaving ? 'Adding...' : 'Add'}</Button>
          </div>
        </div>
      </Modal>

      <Card>
        {entityAttributes.length === 0 ? (
          <div className="text-center py-12 text-gray-500">No attributes assigned yet. Add your first attribute.</div>
        ) : (
          <div className="divide-y divide-gray-200">
            {entityAttributes.map((attr) => (
              <div key={attr.id} className="p-4 flex items-center justify-between hover:bg-gray-50">
                <div>
                  <span className="font-medium text-gray-900">{attr.attributeValue.attribute.name}</span>
                  {attr.attributeValue.attribute.unit && <span className="text-gray-500 text-sm ml-1">({attr.attributeValue.attribute.unit})</span>}
                  <span className="mx-2 text-gray-400">:</span>
                  <span className="text-indigo-600">{attr.attributeValue.label}</span>
                </div>
                <button onClick={() => handleRemoveAttribute(attr.attributeValueId)} className="text-red-600 hover:text-red-800 text-sm">Remove</button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
