import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import {
  CollectionRuleOverrideService,
  CreateCollectionRuleOverrideDto,
  UpdateCollectionRuleOverrideDto,
} from './collection-rule-override.service';

@Controller()
export class CollectionRuleOverrideController {
  constructor(
    private readonly collectionRuleOverrideService: CollectionRuleOverrideService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ALL)
  async findAll(
    @Payload()
    data: {
      tenantId: string;
      provider?: string;
      syncResourceId?: string;
    },
  ) {
    return this.collectionRuleOverrideService.findAll(
      data.tenantId,
      data.provider,
      data.syncResourceId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_ONE)
  async findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.collectionRuleOverrideService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(
    MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.FIND_BY_SYNC_RESOURCE,
  )
  async findBySyncResource(
    @Payload()
    data: {
      tenantId: string;
      provider: string;
      syncResourceId: string;
    },
  ) {
    return this.collectionRuleOverrideService.findBySyncResource(
      data.tenantId,
      data.provider,
      data.syncResourceId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.CREATE)
  async create(
    @Payload() data: { tenantId: string; dto: CreateCollectionRuleOverrideDto },
  ) {
    return this.collectionRuleOverrideService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPDATE)
  async update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateCollectionRuleOverrideDto;
    },
  ) {
    return this.collectionRuleOverrideService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.DELETE)
  async remove(@Payload() data: { tenantId: string; id: string }) {
    return this.collectionRuleOverrideService.remove(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_OVERRIDE.UPSERT)
  async upsert(
    @Payload() data: { tenantId: string; dto: CreateCollectionRuleOverrideDto },
  ) {
    return this.collectionRuleOverrideService.upsert(data.tenantId, data.dto);
  }
}
