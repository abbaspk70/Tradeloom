import { prepareSyncData } from './prepare-sync-data';

const service = (id: string, templatePosition: number) => ({
  id,
  variantKey: 'base',
  serviceTemplate: { position: templatePosition, variantSchema: null },
});
const node = () => ({
  id: 'n1',
  nodeType: { key: 'repair' },
  entity: { id: 'e1', services: [service('low', 1), service('high', 5)] },
});

describe('prepareSyncData', () => {
  it('sends other resource types as they are', () => {
    const data = { id: 's1' };
    expect(prepareSyncData('service', data, ['repair']).data).toBe(data);
  });

  it('keeps services, sorted, for a node type in the filter', () => {
    const data = node();
    const prepared = prepareSyncData('node', data, ['repair']);
    expect(prepared.services).toBe('included');
    const services = (prepared.data.entity as { services: { id: string }[] })
      .services;
    expect(services.map((s) => s.id)).toEqual(['high', 'low']);
    // The shared event data is not changed
    expect(data.entity.services.map((s) => s.id)).toEqual(['low', 'high']);
  });

  it('keeps services for every node type when the filter is empty', () => {
    expect(prepareSyncData('node', node(), []).services).toBe('included');
  });

  it('drops services for a node type outside the filter', () => {
    const prepared = prepareSyncData('node', node(), ['product']);
    expect(prepared.services).toBe('excluded');
    expect(prepared.data.entity).toEqual({ id: 'e1' });
  });
});
