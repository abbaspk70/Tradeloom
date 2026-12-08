import { ConflictException } from '@nestjs/common';
import type { EventBusService, UpdateNodeDraft } from '@app/shared';
import type { NodeService } from '../node.service';
import { ContentDraftService } from './content-draft.service';
import {
  fakePrisma,
  parseDraft,
  type DraftRequest,
  type FakeNode,
} from './content-draft.fake-prisma';

const T = 't1';
const SET = 'set1';
/** The set's updatedAt as the approver saw it */
const SEEN = '2026-12-09T10:00:00.000Z';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const drafted = new Date('2026-12-01T10:00:00Z');

const page = (n: number, name: string, parentId: string | null): FakeNode => ({
  id: id(n),
  tenantId: T,
  name,
  slug: name.toLowerCase(),
  parentId,
  position: 0,
  updatedAt: drafted,
});

function draftRow(position: number, request: DraftRequest) {
  const payload = parseDraft(request);
  return {
    id: `d${position}`,
    position,
    key: payload.action === 'createNode' ? (payload.key ?? null) : null,
    action: payload.action,
    nodeId: payload.action === 'updateNode' ? payload.nodeId : null,
    payload,
    baseUpdatedAt: payload.action === 'updateNode' ? drafted : null,
    status: 'pending',
    error: null,
    warnings: [],
  };
}

function setup(drafts: ReturnType<typeof draftRow>[], nodes: FakeNode[]) {
  const base = fakePrisma({ nodes });
  const prisma = {
    ...base,
    contentChangeSet: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: SET, drafts: [] }),
    },
    contentDraft: {
      updateMany: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn().mockResolvedValue(drafts),
    },
  };
  let created = 100;
  const nodeService = {
    create: jest.fn(
      (_tenant: string, dto: { name: string; parentId: string | null }) => {
        const row = page(++created, dto.name, dto.parentId);
        nodes.push(row);
        return Promise.resolve(row);
      },
    ),
    update: jest.fn().mockResolvedValue({}),
    reorder: jest.fn().mockResolvedValue([]),
  };
  const eventBus = { requestCollectionRule: jest.fn() };
  const service = new ContentDraftService(
    prisma as never,
    nodeService as unknown as NodeService,
    eventBus as unknown as EventBusService,
  );
  const outcome = (draftId: string) =>
    (
      prisma.contentDraft.update.mock.calls as [
        { where: { id: string }; data: Record<string, unknown> },
      ][]
    ).find(([args]) => args.where.id === draftId)?.[0];
  return { prisma, nodeService, eventBus, service, outcome };
}

describe('ContentDraftService.approve', () => {
  it('applies the drafts in order, new pages named by key', async () => {
    const nodes = [page(1, 'Skärm', null), page(2, 'Apple', id(1))];
    const { prisma, nodeService, eventBus, service, outcome } = setup(
      [
        draftRow(0, {
          action: 'createNode',
          key: 'samsung',
          node: { name: 'Samsung', parentId: id(1) },
        }),
        draftRow(1, {
          action: 'createNode',
          key: 's24',
          node: { name: 'Galaxy S24', parentId: 'draft:samsung' },
        }),
        draftRow(2, {
          action: 'reorderNodes',
          parentId: id(1),
          nodeIds: ['draft:samsung', id(2)],
        }),
        draftRow(3, {
          action: 'setCollectionRule',
          nodeId: 'draft:s24',
          provider: 'shopify',
          matchPolicy: 'all',
          rules: [{ column: 'tag', relation: 'equals', condition: 'x' }],
        }),
      ],
      nodes,
    );

    await service.approve(T, SET, 'admin', {
      excludeDraftIds: [],
      seenUpdatedAt: SEEN,
    });

    // Claimed once, in the tenant
    expect(prisma.contentChangeSet.updateMany).toHaveBeenCalledWith({
      where: {
        id: SET,
        tenantId: T,
        status: 'pending',
        updatedAt: new Date(SEEN),
      },
      data: expect.objectContaining({
        status: 'applying',
        decidedByUserId: 'admin',
      }) as unknown,
    });
    expect(nodeService.create.mock.calls[1]).toEqual([
      T,
      expect.objectContaining({ name: 'Galaxy S24', parentId: id(101) }),
    ]);
    expect(nodeService.reorder).toHaveBeenCalledWith(T, id(1), {
      nodeIds: [id(101), id(2)],
    });
    expect(eventBus.requestCollectionRule).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: T, nodeId: id(102), draftId: 'd3' }),
    );
    expect(outcome('d0')?.data).toMatchObject({
      status: 'applied',
      nodeId: id(101),
    });
    expect(outcome('d3')?.data).toMatchObject({ status: 'queued' });
    expect(prisma.contentChangeSet.update).toHaveBeenLastCalledWith({
      where: { id: SET },
      data: { status: 'applied' },
    });
  });

  it('skips an update of a page edited since drafting, and a list changed since', async () => {
    const edited = { ...page(3, 'iPhone 15', id(2)), updatedAt: new Date() };
    const nodes = [page(2, 'Apple', null), edited, page(4, 'iPhone 14', id(2))];
    const { nodeService, service, outcome } = setup(
      [
        draftRow(0, {
          action: 'updateNode',
          nodeId: id(3),
          changes: { title: 'New' },
        }),
        draftRow(1, {
          action: 'reorderNodes',
          parentId: id(2),
          nodeIds: [id(3)],
        }),
        draftRow(2, {
          action: 'updateNode',
          nodeId: id(4),
          changes: { title: 'Ok' },
        }),
      ],
      nodes,
    );

    await service.approve(T, SET, 'admin', {
      excludeDraftIds: [],
      seenUpdatedAt: SEEN,
    });

    expect(outcome('d0')?.data).toMatchObject({ status: 'stale' });
    expect(outcome('d1')?.data).toMatchObject({ status: 'stale' });
    expect(nodeService.reorder).not.toHaveBeenCalled();
    expect(nodeService.update).toHaveBeenCalledTimes(1);
    expect(nodeService.update).toHaveBeenCalledWith(
      T,
      id(4),
      expect.objectContaining({ title: 'Ok' }),
    );
  });

  it('stops at a failed draft; those before stay applied, those after pending', async () => {
    const { prisma, nodeService, service, outcome } = setup(
      [
        draftRow(0, {
          action: 'createNode',
          node: { name: 'A', parentId: null },
        }),
        draftRow(1, {
          action: 'createNode',
          node: { name: 'B', parentId: null },
        }),
        draftRow(2, {
          action: 'createNode',
          node: { name: 'C', parentId: null },
        }),
      ],
      [],
    );
    nodeService.create
      .mockResolvedValueOnce(page(101, 'A', null))
      .mockRejectedValueOnce(
        new ConflictException("Node with slug 'b' already exists"),
      );

    await service.approve(T, SET, 'admin', {
      excludeDraftIds: [],
      seenUpdatedAt: SEEN,
    });

    expect(outcome('d0')?.data).toMatchObject({ status: 'applied' });
    expect(outcome('d1')?.data).toMatchObject({
      status: 'failed',
      error: "Node with slug 'b' already exists",
    });
    expect(outcome('d2')).toBeUndefined();
    expect(prisma.contentChangeSet.update).toHaveBeenLastCalledWith({
      where: { id: SET },
      data: {
        status: 'failed',
        error: "Stopped at draft 2: Node with slug 'b' already exists",
      },
    });
  });

  it('leaves out the drafts the approver excluded, in the set and tenant only', async () => {
    const { prisma, service } = setup([], []);
    await service.approve(T, SET, 'admin', {
      excludeDraftIds: [id(7)],
      seenUpdatedAt: SEEN,
    });
    expect(prisma.contentDraft.updateMany).toHaveBeenCalledWith({
      where: { changeSetId: SET, tenantId: T, id: { in: [id(7)] } },
      data: { status: 'excluded' },
    });
  });

  it('refuses a set that is no longer pending', async () => {
    const { prisma, nodeService, service } = setup([], []);
    prisma.contentChangeSet.updateMany.mockResolvedValue({ count: 0 });
    prisma.contentChangeSet.findFirst.mockResolvedValue({ status: 'applied' });
    await expect(
      service.approve(T, SET, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      }),
    ).rejects.toThrow('The change set is applied');
    expect(nodeService.create).not.toHaveBeenCalled();
  });

  it('refuses a set changed after the approver opened it', async () => {
    const { prisma, nodeService, service } = setup([], []);
    prisma.contentChangeSet.updateMany.mockResolvedValue({ count: 0 });
    prisma.contentChangeSet.findFirst.mockResolvedValue({ status: 'pending' });
    await expect(
      service.approve(T, SET, 'admin', {
        excludeDraftIds: [],
        seenUpdatedAt: SEEN,
      }),
    ).rejects.toThrow('after you opened it');
    expect(nodeService.create).not.toHaveBeenCalled();
  });
});

describe('ContentDraftService.editDraft', () => {
  const later = new Date('2026-12-02T10:00:00Z');

  function editSetup(claimed = 1) {
    const edited = { ...page(1, 'Skal', null), updatedAt: later };
    const drafts = [
      draftRow(0, {
        action: 'updateNode',
        nodeId: id(1),
        changes: { seoTitle: 'Claude’s title', title: 'Claude’s heading' },
      }),
      draftRow(1, { action: 'createNode', key: 'n1', node: { name: 'New' } }),
    ];
    const { prisma, service } = setup(drafts, [edited, page(2, 'Other', null)]);
    const withTx = Object.assign(prisma, {
      contentGuidelines: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: (run: (tx: unknown) => Promise<unknown>) => run(withTx),
    });
    prisma.contentChangeSet.updateMany.mockResolvedValue({ count: claimed });
    prisma.contentChangeSet.findFirst.mockResolvedValue({
      id: SET,
      status: 'pending',
      drafts: [],
    });
    return { prisma, service };
  }

  const edit = (
    service: ContentDraftService,
    draftId: string,
    nodeId: string,
    changes: Record<string, string>,
  ) =>
    service.editDraft(T, SET, draftId, 'admin', {
      draft: parseDraft({
        action: 'updateNode',
        nodeId,
        changes,
      }) as UpdateNodeDraft,
      seenUpdatedAt: SEEN,
    });

  it('replaces the page change whole, at the version the admin saw', async () => {
    const { prisma, service } = editSetup();

    await edit(service, 'd0', id(1), { seoTitle: 'The admin’s title' });

    expect(prisma.contentChangeSet.updateMany).toHaveBeenCalledWith({
      where: {
        id: SET,
        tenantId: T,
        status: 'pending',
        updatedAt: new Date(SEEN),
      },
      data: { updatedAt: expect.any(Date) as unknown },
    });
    // The heading Claude drafted is gone; the page's updatedAt is read again
    expect(prisma.contentDraft.update).toHaveBeenCalledWith({
      where: { id: 'd0' },
      data: {
        payload: {
          action: 'updateNode',
          nodeId: id(1),
          changes: { seoTitle: 'The admin’s title' },
        },
        baseUpdatedAt: later,
        warnings: [],
      },
    });
  });

  it('refuses a new page, and a change moved to another page', async () => {
    const { prisma, service } = editSetup();

    await expect(edit(service, 'd1', id(1), { seoTitle: 'X' })).rejects.toThrow(
      'Only a page change can be edited',
    );
    await expect(edit(service, 'd0', id(2), { seoTitle: 'X' })).rejects.toThrow(
      'same page',
    );
    await expect(
      edit(service, 'nope', id(1), { seoTitle: 'X' }),
    ).rejects.toThrow('Draft not found');
    expect(prisma.contentDraft.update).not.toHaveBeenCalled();
  });

  it('refuses a set changed after the admin opened it', async () => {
    const { prisma, service } = editSetup(0);

    await expect(
      edit(service, 'd0', id(1), { seoTitle: 'Late' }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.contentDraft.update).not.toHaveBeenCalled();
  });
});
