import { Module } from '@nestjs/common';
import { CollectionRuleSetTemplateController } from './collection-rule-set-template.controller';
import { CollectionRuleOverrideController } from './collection-rule-override.controller';
import { CollectionRuleSetTemplateService } from './collection-rule-set-template.service';
import { CollectionRuleOverrideService } from './collection-rule-override.service';
import { CollectionRuleResolverService } from './collection-rule-resolver.service';
import { SyncResourcesModule } from '../sync-resources/sync-resources.module';

/**
 * Collection rule templates and overrides; the resolver is used by the sync processor.
 */
@Module({
  // SyncResourceService names the collections in override responses
  imports: [SyncResourcesModule],
  controllers: [
    CollectionRuleSetTemplateController,
    CollectionRuleOverrideController,
  ],
  providers: [
    CollectionRuleSetTemplateService,
    CollectionRuleOverrideService,
    CollectionRuleResolverService,
  ],
  exports: [CollectionRuleResolverService],
})
export class CollectionRulesModule {}
