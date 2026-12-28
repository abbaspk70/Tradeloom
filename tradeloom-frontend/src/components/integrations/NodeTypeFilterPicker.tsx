'use client';

interface NodeTypeFilterPickerProps {
  nodeTypes: Array<{ id: string; key: string; label: string }>;
  /** Selected node type keys; empty = services for all node types. */
  value: string[];
  onChange: (value: string[]) => void;
}

const labelClass = 'block text-sm font-medium text-gray-700 mb-1';

/** A node mapping set's node type filter: which node types carry their entity's services. */
export function NodeTypeFilterPicker({ nodeTypes, value, onChange }: NodeTypeFilterPickerProps) {
  return (
    <div className="col-span-3">
      <span id="node-type-filter" className={labelClass}>
        Include Services for Node Types
        <span className="text-gray-400 font-normal ml-1">(optional)</span>
      </span>
      <p className="text-xs text-gray-500 mb-2">
        Only include entity services in sync payload when the node is one of these types. Leave empty to include services for all node types.
      </p>
      {nodeTypes.length === 0 ? (
        <p className="text-sm text-gray-500 px-3 py-2 bg-gray-50 rounded-lg border border-gray-200">
          No node types defined. Create node types first to use this filter.
        </p>
      ) : (
        <div role="group" aria-labelledby="node-type-filter" className="flex flex-wrap gap-2">
          {nodeTypes.map((nt) => {
            const isSelected = value.includes(nt.key);
            return (
              <button
                key={nt.key}
                type="button"
                onClick={() => {
                  if (isSelected) {
                    onChange(value.filter((k) => k !== nt.key));
                  } else {
                    onChange([...value, nt.key]);
                  }
                }}
                className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-blue-50 border-blue-300 text-blue-700'
                    : 'bg-white border-gray-300 text-gray-700 hover:border-gray-400'
                }`}
              >
                {nt.label}
                {isSelected && (
                  <span className="ml-1.5 text-blue-500">✓</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {value.length > 0 && (
        <p className="text-xs text-blue-600 mt-2">
          Services will be included in sync payload only for nodes of type: {value.join(', ')}
        </p>
      )}
    </div>
  );
}
