import { Injectable, NotFoundException } from '@nestjs/common';
import {
  PrismaService,
  capped,
  MAX_LIST_RESULTS,
  refuseDeleteInUse,
  EventBusService,
  apiError,
} from '@app/shared';
import type {
  CreateNodeGroupDto,
  ReorderNodeGroupsDto,
  UpdateNodeGroupDto,
} from '@app/shared';
import { NodeGroup } from '@prisma/client';

@Injectable()
export class NodeGroupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  // Get next position for node groups
  private async getNextPosition(tenantId: string): Promise<number> {
    const maxGroup = await this.prisma.nodeGroup.findFirst({
      where: { tenantId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxGroup?.position ?? -1) + 1;
  }

  async create(tenantId: string, dto: CreateNodeGroupDto): Promise<NodeGroup> {
    const position = dto.position ?? (await this.getNextPosition(tenantId));

    return this.prisma.nodeGroup.create({
      data: {
        name: dto.name,
        iconUrl: dto.iconUrl || null,
        position,
        tenantId,
      },
    });
  }

  async findAll(tenantId: string): Promise<NodeGroup[]> {
    return capped(
      await this.prisma.nodeGroup.findMany({
        where: { tenantId },
        orderBy: { position: 'asc' },
        take: MAX_LIST_RESULTS,
      }),
      'node-group.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<NodeGroup> {
    const group = await this.prisma.nodeGroup.findFirst({
      where: { id, tenantId },
    });

    if (!group) {
      throw new NotFoundException(apiError('nodeGroupNotFound'));
    }

    return group;
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateNodeGroupDto,
  ): Promise<NodeGroup> {
    const before = await this.findOne(tenantId, id);

    const updated = await this.prisma.nodeGroup.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.iconUrl !== undefined && { iconUrl: dto.iconUrl }),
        ...(dto.position !== undefined && { position: dto.position }),
      },
    });
    // Its nodes show its name and icon; entities list their nodes in group order
    await this.eventBus.publishLookupChange(
      tenantId,
      'nodeGroup',
      before,
      updated,
    );
    return updated;
  }

  async reorder(
    tenantId: string,
    dto: ReorderNodeGroupsDto,
  ): Promise<NodeGroup[]> {
    const before = await this.prisma.nodeGroup.findMany({
      where: { tenantId, id: { in: dto.nodeGroupIds } },
      select: { id: true, position: true },
    });
    const updates = dto.nodeGroupIds.map((groupId, index) =>
      this.prisma.nodeGroup.updateMany({
        where: { id: groupId, tenantId },
        data: { position: index },
      }),
    );

    await this.prisma.$transaction(updates);
    for (const group of before) {
      await this.eventBus.publishLookupChange(tenantId, 'nodeGroup', group, {
        position: dto.nodeGroupIds.indexOf(group.id),
      });
    }

    return this.findAll(tenantId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: boolean }> {
    const group = await this.findOne(tenantId, id);
    refuseDeleteInUse(
      await this.prisma.node.count({ where: { tenantId, nodeGroupId: id } }),
      'nodeGroup',
      'node',
    );

    await this.prisma.nodeGroup.delete({
      where: { id: group.id },
    });

    return { success: true };
  }
}
