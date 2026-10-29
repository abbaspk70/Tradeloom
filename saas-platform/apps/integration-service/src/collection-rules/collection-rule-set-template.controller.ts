import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import { CollectionRuleSetTemplateService } from './collection-rule-set-template.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class CollectionRuleSetTemplateController {
  constructor(
    private readonly collectionRuleSetTemplateService: CollectionRuleSetTemplateService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ALL)
  async findAll(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ALL
    >,
  ) {
    return this.collectionRuleSetTemplateService.findAll(
      data.tenantId,
      data.provider,
      data.resourceType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ONE)
  async findOne(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ONE
    >,
  ) {
    return this.collectionRuleSetTemplateService.findOne(
      data.tenantId,
      data.id,
    );
  }

  @MessagePattern(
    MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_BY_RESOURCE_TYPE_KEY,
  )
  async findByResourceTypeKey(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_BY_RESOURCE_TYPE_KEY
    >,
  ) {
    return this.collectionRuleSetTemplateService.findByResourceTypeKey(
      data.tenantId,
      data.provider,
      data.resourceType,
      data.resourceTypeKey,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.CREATE)
  async create(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.CREATE
    >,
  ) {
    return this.collectionRuleSetTemplateService.create(
      data.tenantId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPDATE)
  async update(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPDATE
    >,
  ) {
    return this.collectionRuleSetTemplateService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.DELETE)
  async remove(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.DELETE
    >,
  ) {
    return this.collectionRuleSetTemplateService.remove(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPSERT)
  async upsert(
    @Payload()
    data: MessagePayload<
      typeof MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPSERT
    >,
  ) {
    return this.collectionRuleSetTemplateService.upsert(
      data.tenantId,
      data.dto,
    );
  }
}
