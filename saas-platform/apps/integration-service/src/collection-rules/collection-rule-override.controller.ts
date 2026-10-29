import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { CollectionRuleOverrideService } from './collection-rule-override.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class CollectionRuleOverrideController {
  constructor(
    private readonly collectionRuleOverrideService: CollectionRuleOverrideService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL)
  async findAll(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL
    >,
  ) {
    return this.collectionRuleOverrideService.findAll(
      data.tenantId,
      data.provider,
      data.syncResourceId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE)
  async findOne(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE
    >,
  ) {
    return this.collectionRuleOverrideService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(
    MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_BY_SYNC_RESOURCE,
  )
  async findBySyncResource(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_BY_SYNC_RESOURCE
    >,
  ) {
    return this.collectionRuleOverrideService.findBySyncResource(
      data.tenantId,
      data.provider,
      data.syncResourceId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE)
  async create(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE
    >,
  ) {
    return this.collectionRuleOverrideService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE)
  async update(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE
    >,
  ) {
    return this.collectionRuleOverrideService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE)
  async remove(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE
    >,
  ) {
    return this.collectionRuleOverrideService.remove(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPSERT)
  async upsert(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPSERT
    >,
  ) {
    return this.collectionRuleOverrideService.upsert(data.tenantId, data.dto);
  }
}
