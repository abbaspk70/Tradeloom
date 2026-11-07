import { NotFoundException } from '@nestjs/common';
import type { MappingPreviewDto, PrismaService } from '@app/shared';
import type { SourceDataService } from '../source-data/source-data.service';
import { MappingPreviewService } from './mapping-preview.service';

jest.mock('../providers/provider.registry', () => ({
  ProviderRegistry: class {},
}));
import type { ProviderRegistry } from '../providers/provider.registry';

const TENANT = 't1';
const row = (internalField: string, externalField: string, enabled = true) => ({
  internalField,
  externalField,
  transformer: 'string',
  config: null,
  enabled,
});

describe('MappingPreviewService', () => {
  let connection: jest.Mock;
  let nodes: jest.Mock;
  let load: jest.Mock;
  let previewRecord: jest.Mock;
  let service: MappingPreviewService;

  beforeEach(() => {
    connection = jest.fn().mockResolvedValue({ provider: 'shopify' });
    nodes = jest.fn().mockResolvedValue([{ id: 'n1', name: 'Laga iPhone 15' }]);
    load = jest.fn().mockResolvedValue({
      id: 'n1',
      name: 'Laga iPhone 15',
      nodeType: { key: 'product' },
      entity: { id: 'e1', services: [{ id: 's1' }] },
    });
    previewRecord = jest
      .fn()
      .mockImplementation(
        (
          _provider: string,
          _data: unknown,
          mappings: { externalField: string }[],
        ) =>
          Promise.resolve(
            mappings.map((m) => ({ field: m.externalField, value: 'v' })),
          ),
      );
    service = new MappingPreviewService(
      {
        externalConnection: { findFirst: connection },
        node: { findMany: nodes },
      } as unknown as PrismaService,
      { load } as unknown as SourceDataService,
      { previewRecord } as unknown as ProviderRegistry,
    );
  });

  const dto: MappingPreviewDto = {
    connectionId: 'c1',
    resourceType: 'node',
    nodeTypeFilter: undefined,
    skip: undefined,
    fieldMappings: [
      row('name', 'fields.name'),
      row('', 'fields.repairs'),
      row('slug', 'fields.slug', false),
    ],
  };

  it('finds the connection and the record in the caller’s tenant', async () => {
    await service.preview(TENANT, { ...dto, search: 'iphone', skip: 3 });
    expect(connection).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', tenantId: TENANT } }),
    );
    expect(nodes).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: TENANT,
          name: { contains: 'iphone', mode: 'insensitive' },
        },
        skip: 3,
        take: 2,
      }),
    );
    expect(load).toHaveBeenCalledWith(TENANT, 'node', 'n1');
  });

  it('previews the enabled rows with a source, as the set prepares the data', async () => {
    const result = await service.preview(TENANT, {
      ...dto,
      nodeTypeFilter: ['repair'],
    });
    const [, data, mappings] = previewRecord.mock.calls[0] as [
      string,
      { entity: Record<string, unknown> },
      { externalField: string; config: unknown }[],
    ];
    // A product page outside the filter carries no services, as in the sync
    expect(data.entity).toEqual({ id: 'e1' });
    expect(mappings).toEqual([
      expect.objectContaining({
        externalField: 'fields.name',
        config: undefined,
      }),
    ]);
    expect(result).toEqual({
      record: { id: 'n1', name: 'Laga iPhone 15' },
      hasMore: false,
      fields: [
        {
          internalField: 'name',
          externalField: 'fields.name',
          value: 'v',
          error: undefined,
          note: undefined,
        },
      ],
    });
  });

  it('says when another record follows', async () => {
    nodes.mockResolvedValue([
      { id: 'n1', name: 'A' },
      { id: 'n2', name: 'B' },
    ]);
    expect((await service.preview(TENANT, dto)).hasMore).toBe(true);
  });

  it('returns no record when none matches', async () => {
    nodes.mockResolvedValue([]);
    expect(await service.preview(TENANT, dto)).toEqual({
      record: null,
      hasMore: false,
      fields: [],
    });
    expect(load).not.toHaveBeenCalled();
  });

  it('rejects a connection of another tenant', async () => {
    connection.mockResolvedValue(null);
    await expect(service.preview(TENANT, dto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
