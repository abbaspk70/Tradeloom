import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '@app/shared';
import {
  CollectionRuleSetTemplateService,
  CreateCollectionRuleSetTemplateDto,
  UpdateCollectionRuleSetTemplateDto,
} from './collection-rule-set-template.service';

@Controller()
export class CollectionRuleSetTemplateController {
  constructor(
    private readonly collectionRuleSetTemplateService: CollectionRuleSetTemplateService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ALL)
  async findAll(
    @Payload()
    data: {
      tenantId: string;
      provider?: string;
      resourceType?: string;
    },
  ) {
    return this.collectionRuleSetTemplateService.findAll(
      data.tenantId,
      data.provider,
      data.resourceType,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.FIND_ONE)
  async findOne(@Payload() data: { tenantId: string; id: string }) {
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
    data: {
      tenantId: string;
      provider: string;
      resourceType: string;
      resourceTypeKey: string;
    },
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
    data: {
      tenantId: string;
      dto: CreateCollectionRuleSetTemplateDto;
    },
  ) {
    return this.collectionRuleSetTemplateService.create(
      data.tenantId,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPDATE)
  async update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateCollectionRuleSetTemplateDto;
    },
  ) {
    return this.collectionRuleSetTemplateService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.DELETE)
  async remove(@Payload() data: { tenantId: string; id: string }) {
    return this.collectionRuleSetTemplateService.remove(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.COLLECTION_RULE_SET_TEMPLATE.UPSERT)
  async upsert(
    @Payload()
    data: {
      tenantId: string;
      dto: CreateCollectionRuleSetTemplateDto;
    },
  ) {
    return this.collectionRuleSetTemplateService.upsert(
      data.tenantId,
      data.dto,
    );
  }
}
