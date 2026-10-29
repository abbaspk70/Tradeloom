import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import type { MessagePayload } from '@app/shared';
import { FieldMappingService } from './field-mapping.service';
import { Prisma } from '@prisma/client';

@Controller()
export class FieldMappingController {
  constructor(private readonly fieldMappingService: FieldMappingService) {}

  @MessagePattern(MESSAGE_PATTERNS.FIELD_MAPPING_CREATE)
  async create(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_CREATE>,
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
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL>,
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
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE>,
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
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE>,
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
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_DELETE>,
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
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.FIELD_MAPPING_REORDER>,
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
