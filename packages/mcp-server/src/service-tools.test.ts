import { describe, expect, it } from 'vitest';
import { at, at$, connect, id, page } from './test-support';

function service(n: number, extra: Record<string, unknown> = {}) {
  return {
    id: id(n),
    name: `iPhone 13 Skärmbyte ${n}`,
    slug: `iphone-13-skarmbyte-${n}`,
    sku: null,
    price: '1290.00',
    priceIsFrom: false,
    seoTitle: null,
    seoDescription: null,
    descriptionHtml: null,
    isActive: true,
    availability: 'in_stock',
    leadTimeDays: null,
    durationMinutes: null,
    durationMaxMinutes: null,
    campaignPrice: null,
    campaignStartsAt: null,
    campaignEndsAt: null,
    customFields: { symptoms: ['Sprucken'] },
    createdAt: at,
    updatedAt: at,
    serviceTemplateId: id(20),
    entityId: id(30),
    entityVariantId: null,
    serviceOptionId: id(21),
    tenantId: 't1',
    serviceOption: {
      id: id(21),
      key: 'original',
      label: 'Original',
      position: 0,
      isActive: true,
      warrantyMonths: null,
      durationMinutes: null,
      durationMaxMinutes: null,
      description: null,
      createdAt: at,
      updatedAt: at,
      serviceTemplateId: id(20),
      tenantId: 't1',
    },
    ...extra,
  };
}

function changeSet(drafts: Record<string, unknown>[]) {
  return {
    id: id(50),
    title: 'Screen prices',
    summary: '+5 %, rounded to 10',
    status: 'pending',
    createdByUserId: 'u1',
    createdByApiTokenId: 'k1',
    guidelinesUpdatedAt: null,
    decidedByUserId: null,
    decidedAt: null,
    error: null,
    createdAt: at,
    updatedAt: at,
    tenantId: 't1',
    drafts: drafts.map((payload, position) => ({
      id: id(60 + position),
      position,
      action: payload.action,
      targetId: payload.serviceId ?? 'combination',
      payload,
      baseUpdatedAt: at,
      status: 'pending',
      error: null,
      warnings: position === 0 ? ['Price 1000 → 1500 (+50 %)'] : [],
      appliedAt: null,
      createdAt: at,
      changeSetId: id(50),
      tenantId: 't1',
      view: {
        target: `iPhone 13 · Skärmbyte · Original ${position}`,
        entityName: 'iPhone 13',
        serviceTypeName: 'Skärmbyte',
        optionLabel: 'Original',
        current: { price: 1000 },
      },
    })),
  };
}

describe('service tools', () => {
  it('find_services passes the filters and returns summaries with prices as numbers', async () => {
    const { calls, call } = await connect((c) =>
      at$(c, 'GET', '/services') ? { json: page([service(1)]) } : undefined,
    );
    const result = await call('find_services', {
      serviceTemplateId: id(20),
      isActive: 'true',
    });
    expect(result.isError).toBe(false);
    expect(calls[0].url.searchParams.get('serviceTemplateId')).toBe(id(20));
    expect(calls[0].url.searchParams.get('isActive')).toBe('true');
    const answer = result.json() as { services: Record<string, unknown>[] };
    expect(answer.services[0]).toMatchObject({
      id: id(1),
      price: 1290,
      option: 'Original',
      availability: 'in_stock',
    });
    expect(answer.services[0]).not.toHaveProperty('customFields');
  });

  it('get_service has the texts and custom fields', async () => {
    const { call } = await connect((c) =>
      at$(c, 'GET', `/services/${id(1)}`) ? { json: service(1) } : undefined,
    );
    const answer = (await call('get_service', { id: id(1) })).json();
    expect(answer).toMatchObject({
      price: 1290,
      customFields: { symptoms: ['Sprucken'] },
      optionId: id(21),
    });
  });

  it('draft_service_updates starts a service set with the action filled in', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'POST', '/service-drafts')) return undefined;
      const body = c.body as { drafts: Record<string, unknown>[] };
      return { status: 201, json: changeSet(body.drafts) };
    });
    const result = await call('draft_service_updates', {
      title: 'Screen prices',
      summary: '+5 %, rounded to 10',
      updates: [
        { serviceId: id(1), changes: { price: 1500 } },
        {
          serviceId: id(2),
          changes: {
            campaignPrice: 990,
            campaignEndsAt: '2026-12-31T23:00:00Z',
          },
        },
      ],
    });
    expect(result.isError).toBe(false);
    const body = calls[0].body as { drafts: { action: string }[] };
    expect(body.drafts.map((draft) => draft.action)).toEqual([
      'updateService',
      'updateService',
    ]);
    const answer = result.json();
    expect(answer.changeSetId).toBe(id(50));
    expect(answer.added).toEqual([
      expect.objectContaining({
        current: { price: 1000 },
        changes: { price: 1500 },
        warnings: ['Price 1000 → 1500 (+50 %)'],
      }),
      expect.objectContaining({ warnings: [] }),
    ]);
  });

  it('draft_new_services sends new services with the action filled in and reports their fields', async () => {
    const { calls, call } = await connect((c) => {
      if (!at$(c, 'POST', '/service-drafts')) return undefined;
      const body = c.body as { drafts: Record<string, unknown>[] };
      return { status: 201, json: changeSet(body.drafts) };
    });
    const result = await call('draft_new_services', {
      changeSetId: id(50),
      services: [
        {
          entityId: id(30),
          serviceTemplateId: id(20),
          serviceOptionId: id(21),
          fields: { price: 2499 },
        },
      ],
    });
    expect(result.isError).toBe(false);
    const body = calls[0].body as { drafts: Record<string, unknown>[] };
    expect(body.drafts).toEqual([
      {
        action: 'createService',
        entityId: id(30),
        serviceTemplateId: id(20),
        serviceOptionId: id(21),
        fields: { price: 2499 },
      },
    ]);
    expect(result.json().added).toEqual([
      expect.objectContaining({ changes: { price: 2499 } }),
    ]);
  });

  it('refuses what a draft may not change, at the tool', async () => {
    const { calls, call } = await connect(() => undefined);
    const result = await call('draft_service_updates', {
      title: 't',
      summary: 's',
      updates: [{ serviceId: id(1), changes: { name: 'New name' } }],
    });
    expect(result.isError).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('needs a title and summary on the first call', async () => {
    const { calls, call } = await connect(() => undefined);
    const result = await call('draft_service_option_update', {
      serviceOptionId: id(21),
      changes: { warrantyMonths: 12 },
    });
    expect(result.isError).toBe(true);
    expect(result.text).toContain('title and a summary');
    expect(calls).toHaveLength(0);
  });
});
