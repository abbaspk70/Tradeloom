import {
  CleanQueueBodySchema,
  CreateMappingSetSchema,
  DeleteOldLogsQuerySchema,
  ForceRebuildRelationshipsBodySchema,
  IntegrationLogQuerySchema,
  QueueJobsQuerySchema,
  SyncAllEntitiesBodySchema,
  SyncMenuBodySchema,
  UnsyncQuerySchema,
} from './integration.contracts';

describe('integration contracts', () => {
  describe('UnsyncQuerySchema', () => {
    it('deletes from the provider unless explicitly disabled', () => {
      expect(UnsyncQuerySchema.parse({}).deleteFromProvider).toBe(true);
      expect(
        UnsyncQuerySchema.parse({ deleteFromProvider: 'true' })
          .deleteFromProvider,
      ).toBe(true);
      expect(
        UnsyncQuerySchema.parse({ deleteFromProvider: 'false' })
          .deleteFromProvider,
      ).toBe(false);
      expect(
        UnsyncQuerySchema.safeParse({ deleteFromProvider: 'no' }).success,
      ).toBe(false);
    });
  });

  describe('QueueJobsQuerySchema', () => {
    it('splits a comma-separated type list and rejects unknown job states', () => {
      expect(
        QueueJobsQuerySchema.parse({
          type: 'failed, waiting',
          start: '0',
          end: '50',
        }),
      ).toEqual({
        type: ['failed', 'waiting'],
        start: 0,
        end: 50,
      });
      expect(
        QueueJobsQuerySchema.safeParse({ type: 'failed,bogus' }).success,
      ).toBe(false);
    });
  });

  describe('IntegrationLogQuerySchema', () => {
    it('coerces paging values and caps limit at 100', () => {
      expect(
        IntegrationLogQuerySchema.parse({
          page: '3',
          limit: '50',
          level: 'error',
        }),
      ).toEqual({
        page: 3,
        limit: 50,
        level: 'error',
      });
      expect(IntegrationLogQuerySchema.parse({})).toEqual({
        page: 1,
        limit: 50,
      });
      expect(
        IntegrationLogQuerySchema.safeParse({ limit: '500' }).success,
      ).toBe(false);
      expect(
        IntegrationLogQuerySchema.safeParse({ level: 'debug' }).success,
      ).toBe(false);
    });

    it('rejects repeated query keys, which Express turns into arrays', () => {
      expect(
        IntegrationLogQuerySchema.safeParse({
          provider: ['shopify', 'woocommerce'],
        }).success,
      ).toBe(false);
    });
  });

  it('DeleteOldLogsQuerySchema defaults olderThanDays to 30', () => {
    expect(DeleteOldLogsQuerySchema.parse({})).toEqual({ olderThanDays: 30 });
    expect(
      DeleteOldLogsQuerySchema.safeParse({ olderThanDays: '0' }).success,
    ).toBe(false);
  });

  describe('bodies', () => {
    it('reject unknown keys', () => {
      expect(
        SyncAllEntitiesBodySchema.safeParse({ entityTypeKey: 'device' })
          .success,
      ).toBe(true);
      expect(
        SyncAllEntitiesBodySchema.safeParse({
          entityTypeKey: 'device',
          tenantId: 'x',
        }).success,
      ).toBe(false);
    });

    it('default the provider to shopify', () => {
      expect(ForceRebuildRelationshipsBodySchema.parse({})).toEqual({
        provider: 'shopify',
      });
      expect(
        ForceRebuildRelationshipsBodySchema.safeParse({ resourceType: 'menu' })
          .success,
      ).toBe(false);
    });

    it('CleanQueueBodySchema only cleans completed or failed jobs', () => {
      expect(CleanQueueBodySchema.safeParse({ status: 'active' }).success).toBe(
        false,
      );
      expect(
        CleanQueueBodySchema.parse({ status: 'failed', olderThanMs: 1000 }),
      ).toEqual({
        status: 'failed',
        olderThanMs: 1000,
      });
    });

    it('SyncMenuBodySchema accepts dot paths for titleField only', () => {
      const base = { menuHandle: 'main-menu', menuTitle: 'Main menu' };
      expect(
        SyncMenuBodySchema.safeParse({ ...base, titleField: 'seo.title' })
          .success,
      ).toBe(true);
      expect(
        SyncMenuBodySchema.safeParse({ ...base, titleField: 'name[0]' })
          .success,
      ).toBe(false);
    });
  });

  describe('CreateMappingSetSchema', () => {
    const set = (resourceType: string, targetType: string) => ({
      provider: 'shopify',
      resourceType,
      targetType,
    });

    it('accepts collections for nodes only', () => {
      expect(
        CreateMappingSetSchema.safeParse(set('node', 'collection')).success,
      ).toBe(true);
      expect(
        CreateMappingSetSchema.safeParse(set('entity', 'metaobject')).success,
      ).toBe(true);
      for (const resourceType of ['entity', 'service']) {
        const result = CreateMappingSetSchema.safeParse(
          set(resourceType, 'collection'),
        );
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]).toMatchObject({
          path: ['targetType'],
          message: 'Only nodes can sync to collections',
        });
      }
    });
  });
});
