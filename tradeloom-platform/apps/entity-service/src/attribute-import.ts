import { ATTRIBUTE_KEY_PATTERN, importMessage } from '@app/shared';
import type {
  AttributeImportPlanItem,
  AttributeImportRow,
  ImportRowError,
} from '@app/shared';
import { attributeValueKey } from './attribute-value-key';

/** An attribute the tenant has, with its values */
export interface ExistingAttribute {
  key: string;
  name: string;
  values: { value: string; label: string }[];
}

/** A new attribute's own columns, from its first row that gives each */
export type NewAttributeSettings = Pick<
  AttributeImportRow,
  'dataType' | 'unit' | 'isFilterable' | 'singleValue'
>;

export interface AttributeImportPlan {
  // In the file's order
  items: AttributeImportPlanItem[];
  settings: Map<string, NewAttributeSettings>;
  errors: ImportRowError[];
}

interface NumberedRow {
  row: number;
  data: AttributeImportRow;
}

const SETTING_COLUMNS = [
  'name',
  'dataType',
  'unit',
  'isFilterable',
  'singleValue',
] as const;

/**
 * What the attribute import adds: the attributes the tenant lacks and the values each
 * attribute lacks (matched by value, or by label with case ignored). Rows are numbered
 * from 1. Nothing existing is changed, so an existing attribute's own columns are not
 * read; a new one's must agree across its rows.
 */
export function planAttributeImport(
  rows: AttributeImportRow[],
  existing: ExistingAttribute[],
): AttributeImportPlan {
  const existingByKey = new Map(existing.map((a) => [a.key, a]));
  const groups = new Map<string, NumberedRow[]>();
  rows.forEach((data, index) => {
    const group = groups.get(data.key) ?? [];
    group.push({ row: index + 1, data });
    groups.set(data.key, group);
  });

  const plan: AttributeImportPlan = {
    items: [],
    settings: new Map(),
    errors: [],
  };
  for (const [key, group] of groups) {
    const attribute = existingByKey.get(key);
    const name = attribute
      ? attribute.name
      : newAttributeName(key, group, plan);
    const { newValues, existingValues } = valuesToAdd(
      group,
      attribute?.values ?? [],
      plan.errors,
    );
    plan.items.push({
      key,
      name,
      isNew: !attribute,
      newValues,
      existingValues,
    });
  }
  plan.errors.sort((a, b) => a.row - b.row);
  return plan;
}

// A new attribute's key and settings checked; its settings recorded on the plan
function newAttributeName(
  key: string,
  group: NumberedRow[],
  plan: AttributeImportPlan,
): string {
  const first = group[0].row;
  if (!ATTRIBUTE_KEY_PATTERN.test(key)) {
    plan.errors.push({
      row: first,
      error: importMessage('attributeKeyInvalid', { key }),
    });
  }
  const chosen: Partial<Record<(typeof SETTING_COLUMNS)[number], NumberedRow>> =
    {};
  for (const row of group) {
    for (const column of SETTING_COLUMNS) {
      const given = row.data[column];
      if (given === undefined || given === '') continue;
      const earlier = chosen[column];
      if (!earlier) {
        chosen[column] = row;
      } else if (earlier.data[column] !== given) {
        plan.errors.push({
          row: row.row,
          error: importMessage('attributeDiffers', {
            column,
            given: String(given),
            row: String(earlier.row),
            earlier: String(earlier.data[column]),
            key,
          }),
        });
      }
    }
  }
  const name = chosen.name?.data.name;
  if (!name) {
    plan.errors.push({
      row: first,
      error: importMessage('attributeNeedsName', { key }),
    });
  }
  plan.settings.set(key, {
    dataType: chosen.dataType?.data.dataType,
    unit: chosen.unit?.data.unit,
    isFilterable: chosen.isFilterable?.data.isFilterable,
    singleValue: chosen.singleValue?.data.singleValue,
  });
  return name ?? key;
}

// The group's values the attribute lacks, once each; conflicting rows are errors
function valuesToAdd(
  group: NumberedRow[],
  known: { value: string; label: string }[],
  errors: ImportRowError[],
): Pick<AttributeImportPlanItem, 'newValues' | 'existingValues'> {
  const knownValues = new Set(known.map((v) => v.value));
  const knownLabels = new Set(known.map((v) => v.label.toLowerCase()));
  const byValue = new Map<string, { label: string; row: number }>();
  const byLabel = new Map<string, { value: string; row: number }>();
  const newValues: { value: string; label: string }[] = [];
  let existingValues = 0;

  for (const { row, data } of group) {
    if (!data.value && !data.label) continue;
    const label = data.label || data.value || '';
    const value = data.value || attributeValueKey(label);
    if (knownValues.has(value) || knownLabels.has(label.toLowerCase())) {
      existingValues += 1;
      continue;
    }
    const sameValue = byValue.get(value);
    if (sameValue) {
      if (sameValue.label.toLowerCase() !== label.toLowerCase()) {
        errors.push({
          row,
          error: importMessage('valueOnOtherRow', {
            value,
            row: String(sameValue.row),
            label: sameValue.label,
          }),
        });
      }
      continue;
    }
    const sameLabel = byLabel.get(label.toLowerCase());
    if (sameLabel) {
      errors.push({
        row,
        error: importMessage('labelOnOtherRow', {
          label,
          row: String(sameLabel.row),
          value: sameLabel.value,
        }),
      });
      continue;
    }
    byValue.set(value, { label, row });
    byLabel.set(label.toLowerCase(), { value, row });
    newValues.push({ value, label });
  }
  return { newValues, existingValues };
}
