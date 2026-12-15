import {
  ServiceResponseSchema,
  ServiceTemplateResponseSchema,
} from './service.responses';

// Responses arrive as JSON, so build them the way the gateway sends them.
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

const created = new Date('2026-10-01T10:00:00Z');
const template = {
  id: 'st1',
  key: 'battery',
  slug: 'battery',
  name: 'Battery replacement',
  isActive: true,
  position: 0,
  description: {},
  optionsLabel: null,
  namePattern: null,
  iconUrl: null,
  metadata: {},
  warrantyMonths: 12,
  durationMinutes: null,
  durationMaxMinutes: null,
  seoTitleTemplate: null,
  seoDescriptionTemplate: null,
  faq: [],
  customFields: { symptoms: ['Sprucken skärm'] },
  createdAt: created,
  updatedAt: created,
  tenantId: 't1',
};
const option = {
  id: 'o1',
  key: 'original',
  label: 'Original',
  position: 0,
  isActive: true,
  warrantyMonths: null,
  durationMinutes: null,
  durationMaxMinutes: null,
  description: null,
  createdAt: created,
  updatedAt: created,
  serviceTemplateId: 'st1',
  tenantId: 't1',
};
const serviceRow = {
  id: 's1',
  name: 'iPhone 15 battery',
  slug: 'iphone-15-battery',
  sku: null,
  serviceOptionId: 'o1',
  price: '899.5', // Prisma Decimal serialises as a string
  priceIsFrom: false,
  currency: 'SEK',
  seoTitle: null,
  seoDescription: null,
  descriptionHtml: null,
  isActive: true,
  availability: 'order',
  leadTimeDays: 3,
  durationMinutes: null,
  durationMaxMinutes: null,
  campaignPrice: '999.00',
  campaignStartsAt: '2026-12-01T00:00:00.000Z',
  campaignEndsAt: null,
  customFields: {},
  createdAt: created,
  updatedAt: created,
  serviceTemplateId: 'st1',
  entityId: 'e1',
  entityVariantId: null,
  tenantId: 't1',
};

describe('service responses', () => {
  it('accepts a service with its template, entity and no variant', () => {
    const result = ServiceResponseSchema.safeParse(
      asJson({
        ...serviceRow,
        serviceTemplate: template,
        serviceOption: option,
        entity: {
          id: 'e1',
          name: 'iPhone 15',
          slug: 'iphone-15',
          image: null,
          imageAltText: null,
          metadata: null,
          position: 0,
          createdAt: created,
          updatedAt: created,
          tenantId: 't1',
          entityTypeId: null,
          parentId: null,
        },
        entityVariant: null,
      }),
    );
    expect(result.error).toBeUndefined();
  });

  it('rejects a price sent as a number (the UI formats the Decimal string)', () => {
    expect(
      ServiceResponseSchema.safeParse(asJson({ ...serviceRow, price: 899.5 }))
        .success,
    ).toBe(false);
  });

  it('accepts a template with its options, and requires them', () => {
    expect(
      ServiceTemplateResponseSchema.safeParse(
        asJson({ ...template, options: [option] }),
      ).success,
    ).toBe(true);
    expect(
      ServiceTemplateResponseSchema.safeParse(asJson(template)).success,
    ).toBe(false);
  });

  it('rejects a template whose JSON column is not an object', () => {
    expect(
      ServiceTemplateResponseSchema.safeParse(
        asJson({
          ...template,
          options: [option],
          description: 'not-an-object',
        }),
      ).success,
    ).toBe(false);
  });
});
