import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { FieldMappingService } from './field-mapping.service';
import {
  CreateFieldMappingDto,
  UpdateFieldMappingDto,
  ReorderFieldMappingsDto,
} from '@app/shared/dto/integration.dto';
import { Prisma } from '@prisma/client';

@Controller()
export class FieldMappingController {
  constructor(private readonly fieldMappingService: FieldMappingService) {}

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_CREATE)
  async create(
    @Payload() payload: { tenantId: string; data: CreateFieldMappingDto },
  ) {
    // Verify the mapping set belongs to the tenant
    const isOwner = await this.fieldMappingService.verifyMappingSetOwnership(
      payload.data.mappingSetId,
      payload.tenantId,
    );

    if (!isOwner) {
      return null;
    }

    const { mappingSetId, config, ...rest } = payload.data;
    return this.fieldMappingService.create({
      ...rest,
      config: config as Prisma.InputJsonValue,
      mappingSet: { connect: { id: mappingSetId } },
    });
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL)
  async findAll(
    @Payload() payload: { tenantId: string; mappingSetId: string },
  ) {
    // Verify the mapping set belongs to the tenant
    const isOwner = await this.fieldMappingService.verifyMappingSetOwnership(
      payload.mappingSetId,
      payload.tenantId,
    );

    if (!isOwner) {
      return [];
    }

    return this.fieldMappingService.findAllByMappingSet(payload.mappingSetId);
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE)
  async findOne(
    @Payload() payload: { tenantId: string; id: string },
  ) {
    const isOwner = await this.fieldMappingService.verifyOwnership(
      payload.id,
      payload.tenantId,
    );

    if (!isOwner) {
      return null;
    }

    return this.fieldMappingService.findOne(payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE)
  async update(
    @Payload() payload: { tenantId: string; id: string; data: UpdateFieldMappingDto },
  ) {
    const isOwner = await this.fieldMappingService.verifyOwnership(
      payload.id,
      payload.tenantId,
    );

    if (!isOwner) {
      return null;
    }

    const { config, ...rest } = payload.data;
    return this.fieldMappingService.update(payload.id, {
      ...rest,
      config: config as Prisma.InputJsonValue,
    });
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_DELETE)
  async delete(
    @Payload() payload: { tenantId: string; id: string },
  ) {
    const isOwner = await this.fieldMappingService.verifyOwnership(
      payload.id,
      payload.tenantId,
    );

    if (!isOwner) {
      return false;
    }

    return this.fieldMappingService.delete(payload.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_REORDER)
  async reorder(
    @Payload() payload: {
      tenantId: string;
      mappingSetId: string;
      data: ReorderFieldMappingsDto;
    },
  ) {
    const isOwner = await this.fieldMappingService.verifyMappingSetOwnership(
      payload.mappingSetId,
      payload.tenantId,
    );

    if (!isOwner) {
      return [];
    }

    return this.fieldMappingService.reorder(
      payload.mappingSetId,
      payload.data.fieldMappingIds,
    );
  }
}

