import {
  applyCustomFieldChanges,
  customFieldProblems,
  resolveCustomFields,
  type CustomFieldDefinition,
} from './custom-fields';

const fields: CustomFieldDefinition[] = [
  { key: 'symptoms', appliesTo: 'serviceTemplate', type: 'textList' },
  { key: 'included', appliesTo: 'serviceTemplate', type: 'text' },
  { key: 'note', appliesTo: 'service', type: 'text' },
  { key: 'parts', appliesTo: 'service', type: 'number' },
  { key: 'popular', appliesTo: 'serviceTemplate', type: 'boolean' },
];

describe('customFieldProblems', () => {
  it('accepts values of each field’s type, and null to clear', () => {
    expect(
      customFieldProblems(
        fields,
        {
          symptoms: ['Sprucken skärm'],
          included: 'Test efter reparation',
          note: null,
          parts: 2,
          popular: true,
        },
        'service',
      ),
    ).toEqual([]);
  });

  it('names unknown keys and values of another type', () => {
    expect(
      customFieldProblems(
        fields,
        { colour: 'red', parts: '2', symptoms: 'Sprucken', popular: 1 },
        'service',
      ),
    ).toEqual([
      "Unknown custom field 'colour'",
      "Custom field 'parts' takes a number value",
      "Custom field 'symptoms' takes a textList value",
      "Custom field 'popular' takes a boolean value",
    ]);
  });

  it('keeps per-repair fields off repair types', () => {
    expect(
      customFieldProblems(
        fields,
        { note: 'x', included: 'y' },
        'serviceTemplate',
      ),
    ).toEqual(["Custom field 'note' is set per repair, not on repair types"]);
  });
});

describe('applyCustomFieldChanges', () => {
  it('keeps keys not sent, removes cleared and empty ones', () => {
    expect(
      applyCustomFieldChanges(
        { symptoms: ['a'], included: 'b', note: 'c' },
        { included: null, note: '  ', parts: 3, symptoms: [] },
      ),
    ).toEqual({ parts: 3 });
    expect(applyCustomFieldChanges(null, { note: 'x' })).toEqual({ note: 'x' });
  });
});

describe('resolveCustomFields', () => {
  it('lets the repair’s own value win over its repair type’s', () => {
    expect(
      resolveCustomFields(
        { symptoms: ['Sprucken'], included: 'Test' },
        { included: 'Test och rengöring', note: 'Snabb' },
      ),
    ).toEqual({
      symptoms: ['Sprucken'],
      included: 'Test och rengöring',
      note: 'Snabb',
    });
    expect(resolveCustomFields(undefined, [])).toEqual({});
  });
});
