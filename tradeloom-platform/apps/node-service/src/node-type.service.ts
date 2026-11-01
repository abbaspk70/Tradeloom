import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import {
  PrismaService,
  capped,
  MAX_LIST_RESULTS,
  refuseDeleteInUse,
  EventBusService,
} from '@app/shared';
import type { CreateNodeTypeDto, UpdateNodeTypeDto } from '@app/shared';
import { NodeType } from '@prisma/client';

@Injectable()
export class NodeTypeService {
  private readonly logger = new Logger(NodeTypeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
  ) {}

  private async getNextPosition(tenantId: string): Promise<number> {
    const maxType = await this.prisma.nodeType.findFirst({
      where: { tenantId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (maxType?.position ?? -1) + 1;
  }

  async create(tenantId: string, dto: CreateNodeTypeDto): Promise<NodeType> {
    // Check if key already exists for this tenant
    const existing = await this.prisma.nodeType.findUnique({
      where: { tenantId_key: { tenantId, key: dto.key } },
    });

    if (existing) {
      throw new ConflictException(
        `Node type with key '${dto.key}' already exists`,
      );
    }

    const position = dto.position ?? (await this.getNextPosition(tenantId));

    return this.prisma.nodeType.create({
      data: {
        key: dto.key,
        label: dto.label,
        description: dto.description,
        position,
        tenantId,
      },
    });
  }

  async findAll(tenantId: string): Promise<NodeType[]> {
    return capped(
      await this.prisma.nodeType.findMany({
        where: { tenantId },
        orderBy: { position: 'desc' },
        take: MAX_LIST_RESULTS,
      }),
      'node-type.findAll',
    );
  }

  async findOne(tenantId: string, id: string): Promise<NodeType> {
    const nodeType = await this.prisma.nodeType.findFirst({
      where: { id, tenantId },
    });

    if (!nodeType) {
      throw new NotFoundException(`Node type with ID '${id}' not found`);
    }

    return nodeType;
  }

  async findByKey(tenantId: string, key: string): Promise<NodeType | null> {
    return this.prisma.nodeType.findUnique({
      where: { tenantId_key: { tenantId, key } },
    });
  }

  async update(
    tenantId: string,
    id: string,
    dto: UpdateNodeTypeDto,
  ): Promise<NodeType> {
    const before = await this.findOne(tenantId, id);

    // Check for key uniqueness if updating key
    if (dto.key) {
      const existing = await this.prisma.nodeType.findFirst({
        where: { tenantId, key: dto.key, NOT: { id } },
      });
      if (existing) {
        throw new ConflictException(
          `Node type with key '${dto.key}' already exists`,
        );
      }
    }

    const updated = await this.prisma.nodeType.update({
      where: { id },
      data: {
        key: dto.key,
        label: dto.label,
        description: dto.description,
        position: dto.position,
      },
    });
    // Nodes of this type send its key
    await this.eventBus.publishLookupChange(
      tenantId,
      'nodeType',
      before,
      updated,
    );
    return updated;
  }

  async reorder(tenantId: string, typeIds: string[]): Promise<NodeType[]> {
    const totalItems = typeIds.length;
    await Promise.all(
      typeIds.map((id, index) =>
        this.prisma.nodeType.updateMany({
          where: { id, tenantId },
          data: { position: totalItems - 1 - index },
        }),
      ),
    );

    return this.findAll(tenantId);
  }

  async delete(tenantId: string, id: string): Promise<{ success: boolean }> {
    await this.findOne(tenantId, id);
    refuseDeleteInUse(
      await this.prisma.node.count({ where: { tenantId, nodeTypeId: id } }),
      'node type',
      ['node', 'nodes'],
    );
    await this.prisma.nodeType.delete({ where: { id } });
    return { success: true };
  }
}
