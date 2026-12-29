import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { optionKeyFromLabel, ServiceOptionWriter } from './service-options';

const TENANT = '11111111-1111-4111-8111-111111111111';

const row = (id: string, key: string | null, label: string | null) => ({
  id,
  key,
  label,
  position: 0,
  isActive: true,
  warrantyMonths: null,
  durationMinutes: null,
  description: null,
  serviceTemplateId: 'tpl1',
  tenantId: TENANT,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const setup = (existing: ReturnType<typeof row>[], inUse = 0) => {
  const tx = {
    serviceOption: {
      findMany: jest.fn().mockResolvedValue(existing),
      create: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    service: { count: jest.fn().mockResolvedValue(inUse) },
  };
  return {
    tx,
    db: tx as unknown as Prisma.TransactionClient,
    writer: new ServiceOptionWriter(),
  };
};
// What the writer wrote, in order: [kind, data]
const writes = (tx: ReturnType<typeof setup>['tx']) => [
  ...(
    tx.serviceOption.updateMany.mock.calls as [
      { where: { id: string }; data: Record<string, unknown> },
    ][]
  ).map(([args]) => ['update', args.where.id, args.data]),
  ...(
    tx.serviceOption.create.mock.calls as [{ data: Record<string, unknown> }][]
  ).map(([args]) => ['create', args.data]),
];

describe('optionKeyFromLabel', () => {
  it('slugs the label and keeps keys unique', () => {
    expect(optionKeyFromLabel('Premium', new Set())).toBe('premium');
    expect(optionKeyFromLabel('Glas & ram', new Set())).toBe('glas-ram');
    expect(optionKeyFromLabel('Premium', new Set(['premium']))).toBe(
      'premium-2',
    );
  });
});

describe('ServiceOptionWriter', () => {
  it('gives a new type one unnamed option', async () => {
    const { tx, db, writer } = setup([]);
    await writer.create(db, TENANT, 'tpl1');
    expect(tx.serviceOption.create).toHaveBeenCalledWith({
      data: {
        key: null,
        label: null,
        position: 0,
        tenantId: TENANT,
        serviceTemplateId: 'tpl1',
      },
    });
  });

  it('names the unnamed option and adds another: services stay on the first', async () => {
    const { tx, db, writer } = setup([row('o1', null, null)]);
    await writer.replace(db, TENANT, 'tpl1', [
      { id: 'o1', label: 'Original', warrantyMonths: 12 },
      { label: 'Premium' },
    ]);
    expect(writes(tx)).toEqual([
      [
        'update',
        'o1',
        { key: 'original', label: 'Original', position: 1, warrantyMonths: 12 },
      ],
      [
        'create',
        {
          key: 'premium',
          label: 'Premium',
          position: 0,
          tenantId: TENANT,
          serviceTemplateId: 'tpl1',
        },
      ],
    ]);
    expect(tx.serviceOption.deleteMany).not.toHaveBeenCalled();
  });

  it('keeps a key once set, and a name once given', async () => {
    const named = [row('o1', 'original', 'Original')];
    await expect(
      setup(named).writer.replace(setup(named).db, TENANT, 'tpl1', [
        { id: 'o1', key: 'oem', label: 'OEM' },
      ]),
    ).rejects.toThrow('The key of "Original" is fixed: original');
    await expect(
      setup(named).writer.replace(setup(named).db, TENANT, 'tpl1', [
        { id: 'o1', label: null },
      ]),
    ).rejects.toThrow(BadRequestException);
  });

  it('renames an option without changing its key', async () => {
    const { tx, db, writer } = setup([row('o1', 'original', 'Original')]);
    await writer.replace(db, TENANT, 'tpl1', [{ id: 'o1', label: 'OEM' }]);
    expect(writes(tx)).toEqual([
      ['update', 'o1', { key: 'original', label: 'OEM', position: 0 }],
    ]);
  });

  it('deletes options left out, unless services use them', async () => {
    const existing = [
      row('o1', 'original', 'Original'),
      row('o2', 'premium', 'Premium'),
    ];
    const free = setup(existing);
    await free.writer.replace(free.db, TENANT, 'tpl1', [
      { id: 'o1', label: 'Original' },
    ]);
    expect(free.tx.serviceOption.deleteMany).toHaveBeenCalledWith({
      where: { tenantId: TENANT, id: { in: ['o2'] } },
    });

    const used = setup(existing, 38);
    await expect(
      used.writer.replace(used.db, TENANT, 'tpl1', [
        { id: 'o1', label: 'Original' },
      ]),
    ).rejects.toThrow(
      new ConflictException(
        'Premium: still used by 38 service(s). Move them to another option first.',
      ),
    );
    expect(used.tx.serviceOption.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses an option id that is not the type's", async () => {
    const { db, writer } = setup([row('o1', 'original', 'Original')]);
    await expect(
      writer.replace(db, TENANT, 'tpl1', [
        { id: 'o1', label: 'Original' },
        { id: 'o-elsewhere', label: 'Premium' },
      ]),
    ).rejects.toThrow('Option o-elsewhere not found');
  });

  it('adds CSV names a type lacks, the first one naming its unnamed option', async () => {
    const { tx, db, writer } = setup([row('o1', null, null)]);
    await writer.addNames(db, TENANT, 'tpl1', ['Original', 'Premium']);
    expect(writes(tx)).toEqual([
      ['update', 'o1', { key: 'original', label: 'Original', position: 1 }],
      [
        'create',
        {
          key: 'premium',
          label: 'Premium',
          position: 0,
          tenantId: TENANT,
          serviceTemplateId: 'tpl1',
        },
      ],
    ]);

    // Names it has (by name or key) change nothing
    const known = setup([row('o1', 'original', 'Original')]);
    await known.writer.addNames(known.db, TENANT, 'tpl1', [
      'original',
      'ORIGINAL',
    ]);
    expect(writes(known.tx)).toEqual([]);
  });
});
