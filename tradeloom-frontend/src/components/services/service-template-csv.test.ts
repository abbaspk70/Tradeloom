import { describe, expect, it } from 'vitest';
import type { CustomField, ServiceTemplate } from '@/types';
import { parseServiceTemplateCSV, serviceTemplatesCSV } from './service-template-csv';

const fields = [{ key: 'parts', label: 'Parts', type: 'textList' }] as CustomField[];
const template = {
  key: 'screen',
  slug: 'skarmbyte',
  name: 'Skärmbyte',
  isActive: true,
  description: { html_template: '<p>Byte av "skärm", snabbt</p>\n<p>Rad 2</p>' },
  options: [{ label: 'Original' }, { label: null }, { label: 'Kopia' }],
  optionsLabel: 'Kvalitet',
  iconUrl: 'https://cdn.example/screen.svg',
  warrantyMonths: 6,
  durationMinutes: 30,
  durationMaxMinutes: null,
  seoTitleTemplate: 'Byt skärm {entity_name}',
  seoDescriptionTemplate: null,
  faq: [{ question: 'Hur länge?', answer: '30 min' }],
  customFields: { parts: ['Glas', 'LCD'] },
} as unknown as ServiceTemplate;

describe('service type CSV', () => {
  it('imports its own export unchanged', () => {
    expect(parseServiceTemplateCSV(serviceTemplatesCSV([template], fields), fields)).toEqual([
      {
        key: 'screen',
        slug: 'skarmbyte',
        name: 'Skärmbyte',
        isActive: true,
        description: JSON.stringify(template.description),
        options: 'Original|Kopia',
        optionsLabel: 'Kvalitet',
        iconUrl: 'https://cdn.example/screen.svg',
        warrantyMonths: 6,
        durationMinutes: 30,
        // Empty in the export (no value): kept, not cleared
        durationMaxMinutes: undefined,
        seoTitleTemplate: 'Byt skärm {entity_name}',
        seoDescriptionTemplate: undefined,
        faq: [{ question: 'Hur länge?', answer: '30 min' }],
        customFields: { parts: ['Glas', 'LCD'] },
      },
    ]);
  });

  it('reads columns by name in any order and leaves missing ones out', () => {
    expect(parseServiceTemplateCSV('name;key;isActive\nSkärmbyte;screen;nej', [])).toEqual([
      expect.objectContaining({ key: 'screen', name: 'Skärmbyte', isActive: false, slug: undefined, description: undefined }),
    ]);
  });

  it('skips rows without key or name', () => {
    expect(parseServiceTemplateCSV('key,name\n,a\nb,\nc,C', [])).toEqual([expect.objectContaining({ key: 'c' })]);
  });

  it('keeps the stored flag for an empty cell and refuses an unreadable one', () => {
    expect(parseServiceTemplateCSV('key,name,isActive\na,A,', [])[0].isActive).toBeUndefined();
    expect(() => parseServiceTemplateCSV('key,name,isActive\na,A,kanske', [])).toThrow(
      'Row 2: isActive "kanske" is not yes or no',
    );
  });

  it('keeps a value for an empty cell, clears it for "-" and refuses an unreadable one', () => {
    expect(parseServiceTemplateCSV('key,name,warrantyMonths\na,A,', [])[0].warrantyMonths).toBeUndefined();
    const cleared = parseServiceTemplateCSV('key,name,warrantyMonths,optionsLabel,seoTitleTemplate,faq,iconUrl,custom.parts\na,A,-,-,-,-,-,-', fields)[0];
    expect(cleared).toMatchObject({ warrantyMonths: null, optionsLabel: null, seoTitleTemplate: null, faq: [], iconUrl: null, customFields: { parts: null } });
    expect(() => parseServiceTemplateCSV('key,name,durationMinutes\na,A,30 min', [])).toThrow(
      'Row 2: durationMinutes "30 min" is not a whole number',
    );
  });

  it('reports a JSON cell (FAQ, description) that is not JSON with its row', () => {
    expect(() => parseServiceTemplateCSV('key,name,faq\na,A,{oops', [])).toThrow('Row 2: faq is not valid JSON');
    expect(() => parseServiceTemplateCSV('key,name,description\na,A,{oops', [])).toThrow('Row 2: description is not valid JSON');
  });

  it('ignores the old isPrimary and ui columns of an earlier export', () => {
    const [row] = parseServiceTemplateCSV('key,name,isPrimary,ui\na,A,true,{"icon":"x"}', []);
    expect(row).not.toHaveProperty('isPrimary');
    expect(row).not.toHaveProperty('ui');
  });

  it('refuses a file without key and name columns or rows', () => {
    expect(() => parseServiceTemplateCSV('key,title\na,b', [])).toThrow('The CSV needs the columns key, name');
    expect(() => parseServiceTemplateCSV('key,name\n', [])).toThrow('The CSV needs a header and at least one row');
  });
});
