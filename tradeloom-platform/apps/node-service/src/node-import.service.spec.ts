import type { PrismaService } from '@app/shared';
import { NodeImportService } from './node-import.service';
import type { NodeEvents } from './node-events';
import type { NodeService } from './node.service';

const TENANT = '11111111-1111-4111-8111-111111111111';

const CLOUDINARY =
  'https://res.cloudinary.com/demo/image/upload/v1/t/nodes/iphone.jpg';

const node = (
  id: string,
  name: string,
  parentId: string | null = null,
  image: string | null = null,
) => ({
  id,
  slug: id,
  name,
  parentId,
  entityId: null,
  nodeGroupId: null,
  nodeTypeId: null,
  title: null,
  shortDescription: null,
  descriptionHtml: null,
  image,
  seoTitle: null,
  seoDescription: null,
  isActive: true,
  isPrimary: false,
  isMenuItem: false,
  position: 0,
});

function setup() {
  let created = 0;
  const prisma = {
    node: {
      // apple ← iphone; two nodes share the name "Tillbehör"
      findMany: jest
        .fn()
        .mockResolvedValue([
          node('apple', 'Apple'),
          node('iphone', 'iPhone', 'apple', CLOUDINARY),
          node('tillbehor-1', 'Tillbehör'),
          node('tillbehor-2', 'Tillbehör'),
        ]),
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: object }) =>
          Promise.resolve({ ...node(where.id, where.id), ...data }),
      ),
      create: jest.fn(({ data }: { data: { slug: string } }) =>
        Promise.resolve({ ...data, id: `new-${++created}` }),
      ),
    },
    entity: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { id: 'e1', name: 'iPhone 15', slug: 'iphone-15' },
        ]),
    },
    nodeGroup: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'g1', name: 'Reparationer' }]),
    },
    nodeType: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 't1', label: 'Produkt', key: 'product' }]),
    },
  };
  const events = { publishBulk: jest.fn().mockResolvedValue(undefined) };
  const nodes = {
    getNextPosition: jest.fn().mockResolvedValue(0),
    queueImageUpload: jest.fn(),
    releaseImages: jest.fn(),
    // The tenant's own images (isTenantImage): the test account's
    ownImage: () => (url: string) =>
      url.startsWith('https://res.cloudinary.com/demo/'),
  };
  const service = new NodeImportService(
    prisma as unknown as PrismaService,
    events as unknown as NodeEvents,
    nodes as unknown as NodeService,
  );
  const run = (rows: object[]) =>
    service.bulkImport(TENANT, { nodes: rows } as never);
  return { prisma, events, nodes, run };
}

describe('NodeImportService.bulkImport', () => {
  it('reads every lookup of the caller’s tenant only', async () => {
    const { prisma, run } = setup();
    await run([]);
    for (const model of [
      prisma.node,
      prisma.entity,
      prisma.nodeGroup,
      prisma.nodeType,
    ]) {
      expect(model.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { tenantId: TENANT } }),
      );
    }
  });

  it('matches references by slug, key, name or id and creates new rows in the tenant', async () => {
    const { prisma, run } = setup();
    const result = await run([
      {
        name: 'Laga iPhone 15',
        parentName: 'iphone',
        entityName: 'iPhone 15',
        nodeGroupName: 'g1',
        nodeTypeName: 'product',
      },
    ]);
    expect(result).toEqual({ created: 1, updated: 0, errors: [] });
    expect(prisma.node.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: TENANT,
        slug: 'laga-iphone-15',
        parentId: 'iphone',
        entityId: 'e1',
        nodeGroupId: 'g1',
        nodeTypeId: 't1',
      }) as unknown,
    });
  });

  it('finds a parent created earlier in the same file', async () => {
    const { prisma, run } = setup();
    await run([{ name: 'Samsung' }, { name: 'Galaxy', parentName: 'Samsung' }]);
    expect(prisma.node.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({
        slug: 'galaxy',
        parentId: 'new-1',
      }) as unknown,
    });
  });

  it('updates a row whose slug exists, touching only the columns in the file', async () => {
    const { prisma, events, run } = setup();
    const result = await run([
      { name: 'iPhone', slug: 'iphone', isActive: false },
    ]);
    expect(result).toMatchObject({ created: 0, updated: 1 });
    expect(prisma.node.update).toHaveBeenCalledWith({
      where: { id: 'iphone' },
      data: { name: 'iPhone', isActive: false },
    });
    // Published with each updated node's snapshot from before the import
    const [, , updated, previous] = events.publishBulk.mock.calls[0] as [
      string,
      unknown,
      unknown,
      Map<string, { parentId: string | null }>,
    ];
    expect(updated).toHaveLength(1);
    expect(previous.get('iphone')?.parentId).toBe('apple');
  });

  it('clears the parent, entity and texts a row sends as empty ("-" in the file)', async () => {
    const { prisma, run } = setup();
    await run([
      {
        name: 'iPhone',
        slug: 'iphone',
        parentName: '',
        entityName: '',
        title: '',
        image: '',
      },
    ]);
    expect(prisma.node.update).toHaveBeenCalledWith({
      where: { id: 'iphone' },
      data: {
        name: 'iPhone',
        parentId: null,
        entityId: null,
        title: null,
        image: null,
      },
    });
  });

  it('syncs every written node at once and copies a new image address in the background', async () => {
    const { prisma, events, nodes, run } = setup();
    await run([
      // Replaces a Cloudinary image with another site's: copied, written back later
      { name: 'iPhone', slug: 'iphone', image: 'https://shop.example/new.jpg' },
      // A new node with another site's image: created without one, then copied
      { name: 'Skal', slug: 'skal', image: 'https://shop.example/skal.jpg' },
      // The image it already has: nothing to copy or write
      { name: 'iPhone', slug: 'iphone', image: CLOUDINARY },
    ]);

    expect(prisma.node.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'iphone' },
      data: { name: 'iPhone' },
    });
    expect(prisma.node.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ slug: 'skal', image: null }) as object,
    });
    expect(nodes.queueImageUpload.mock.calls).toEqual([
      [
        TENANT,
        { id: 'iphone', slug: 'iphone', name: 'iPhone' },
        'https://shop.example/new.jpg',
        CLOUDINARY,
      ],
      [
        TENANT,
        { id: 'new-1', slug: 'skal', name: 'Skal' },
        'https://shop.example/skal.jpg',
        null,
      ],
    ]);
    // No node waits for its image to sync the rest of the row
    const [, created, updated] = events.publishBulk.mock.calls[0] as [
      string,
      Array<{ id: string }>,
      Array<{ id: string }>,
    ];
    expect(created.map((n) => n.id)).toEqual(['new-1']);
    expect(updated.map((n) => n.id)).toEqual(['iphone', 'iphone']);
  });

  it('reports a row’s unknown or ambiguous reference and goes on with the others', async () => {
    const { prisma, run } = setup();
    const result = await run([
      { name: 'A', parentName: 'Tillbehör' },
      { name: 'B', nodeTypeName: 'missing' },
      { name: 'C' },
    ]);
    expect(result.created).toBe(1);
    expect(result.errors.map((e) => e.row)).toEqual([1, 2]);
    expect(result.errors[0].error).toMatch(/Tillbehör/);
    expect(prisma.node.create).toHaveBeenCalledTimes(1);
  });

  it('refuses to move a node under itself or its descendant, also through rows earlier in the file', async () => {
    const { prisma, run } = setup();
    const result = await run([
      { name: 'Apple', slug: 'apple', parentName: 'iphone' },
      { name: 'Apple', slug: 'apple', parentName: 'apple' },
      // Moves iPhone to the top, then Apple under it: allowed now
      { name: 'iPhone', slug: 'iphone', parentName: '' },
      { name: 'Apple', slug: 'apple', parentName: 'iphone' },
      // iPhone under Apple would close the loop the previous row made possible
      { name: 'iPhone', slug: 'iphone', parentName: 'apple' },
    ]);
    expect(result.errors).toEqual([
      {
        row: 1,
        error: 'Parent node "iphone" is this node or one of its descendants',
      },
      {
        row: 2,
        error: 'Parent node "apple" is this node or one of its descendants',
      },
      {
        row: 5,
        error: 'Parent node "apple" is this node or one of its descendants',
      },
    ]);
    expect(prisma.node.update.mock.calls.map(([args]) => args)).toEqual([
      { where: { id: 'iphone' }, data: { name: 'iPhone', parentId: null } },
      { where: { id: 'apple' }, data: { name: 'Apple', parentId: 'iphone' } },
    ]);
  });
});
