import { Prisma } from '@prisma/client';
import type { PrismaService } from '@app/shared';
import { SourceDataService } from './source-data.service';

const template = (id: string, position: number) => ({
  id,
  key: id,
  name: id,
  position,
});
// The template's options: base below pro
const optionPositions: Record<string, number> = { base: 1, pro: 2 };
const service = (
  id: string,
  optionKey: string,
  templatePosition: number,
  price: string | null,
) => ({
  id,
  name: id,
  slug: id,
  sku: null,
  price: price === null ? null : new Prisma.Decimal(price),
  serviceOption: { key: optionKey, position: optionPositions[optionKey] },
  image: null,
  isActive: true,
  serviceTemplate: template(`t${templatePosition}`, templatePosition),
  entityVariant: null,
});

const node = {
  id: 'n1',
  name: 'Screen',
  slug: 'screen',
  parentId: null,
  entityId: 'e1',
  nodeGroupId: null,
  nodeType: null,
  nodeGroup: null,
  parent: null,
  children: [],
  createdAt: new Date(0),
  updatedAt: new Date(0),
  entity: {
    id: 'e1',
    name: 'iPhone',
    slug: 'iphone',
    image: null,
    attributeValues: [],
    entityType: null,
    services: [
      service('free-base', 'base', 1, '0'),
      service('quote-pro', 'pro', 1, null),
      service('top', 'base', 9, '10.50'),
    ],
  },
};

describe('SourceDataService.node', () => {
  const setup = () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const locations = jest.fn().mockResolvedValue([
      {
        name: 'PhoneNeed Odengatan',
        slug: 'stockholm-odengatan',
        street: 'Odengatan 27',
        postalCode: '113 51',
        city: 'Stockholm',
        country: 'SE',
        latitude: null,
        longitude: null,
        phone: null,
        email: null,
        openingHours: null,
      },
    ]);
    const prisma = {
      node: {
        findFirst: jest.fn((args: { select?: unknown }) =>
          Promise.resolve(
            args.select ? { slug: 'screen', parentId: null } : node,
          ),
        ),
        findMany,
      },
      businessProfile: { findUnique: () => Promise.resolve(null) },
      shopLocation: { findMany: locations },
    } as unknown as PrismaService;
    return { findMany, locations, subject: new SourceDataService(prisma) };
  };

  it('orders services for providers and keeps a price of 0', async () => {
    const { subject } = setup();
    const data = await subject.node('t1', 'n1');
    expect(
      data.entity?.services?.map((s) => [
        s.id,
        s.price,
        s.serviceTemplate?.position,
      ]),
    ).toEqual([
      ['top', 10.5, 9],
      ['quote-pro', null, 1],
      ['free-base', 0, 1],
    ]);
  });

  it('has no related nodes without a node group, and does not query for them', async () => {
    const { subject, findMany } = setup();
    const data = await subject.node('t1', 'n1');
    expect(data.relatedNodes).toEqual([]);
    // Only the entity's pages are read (entityPages), not a group's nodes
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 't1', entityId: 'e1', isActive: true },
      }),
    );
  });

  it('names the active locations as where the device’s repairs are offered', async () => {
    const { subject, locations } = setup();
    const data = await subject.node('t1', 'n1');
    expect(locations).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', isActive: true } }),
    );
    const offers = (data.jsonLd as { offers: Record<string, unknown> }).offers;
    expect(offers.availableAtOrFrom).toEqual([
      expect.objectContaining({ name: 'PhoneNeed Odengatan' }),
    ]);
  });
});

describe('SourceDataService images', () => {
  const load = (pageImage: string | null) => {
    const page = {
      ...node,
      image: pageImage,
      entity: { ...node.entity, image: 'https://cdn/iphone.png' },
    };
    const prisma = {
      node: {
        findFirst: jest.fn((args: { select?: unknown }) =>
          Promise.resolve(
            args.select ? { slug: 'screen', parentId: null } : page,
          ),
        ),
        findMany: jest.fn().mockResolvedValue([]),
      },
      businessProfile: { findUnique: () => Promise.resolve(null) },
      shopLocation: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    return new SourceDataService(prisma).node('t1', 'n1');
  };

  it("sends a page's own image, else its entity's", async () => {
    expect((await load('https://cdn/own.png')).image).toBe(
      'https://cdn/own.png',
    );
    expect((await load(null)).image).toBe('https://cdn/iphone.png');
    expect((await load('')).image).toBe('https://cdn/iphone.png');
  });

  it("sends its own image only, with that image's alt text, as ownImage", async () => {
    const own = await load('https://cdn/own.png');
    expect(own.ownImage).toBe('https://cdn/own.png');
    expect(own.ownImageAltText).toBe('Screen');
    // No image of its own: empty, whatever its entity has
    for (const empty of [null, '']) {
      const borrowed = await load(empty);
      expect(borrowed.ownImage).toBeNull();
      expect(borrowed.ownImageAltText).toBeNull();
    }
  });

  it('describes a page image with its alt text, else what the image shows', async () => {
    // The entity's image: the entity's name (it has no alt text)
    expect((await load(null)).imageAltText).toBe('iPhone');
    // Its own image: the page's name
    expect((await load('https://cdn/own.png')).imageAltText).toBe('Screen');
  });

  it("describes the entity's image with its alt text, else its name", async () => {
    expect((await load(null)).entity?.imageAltText).toBe('iPhone');
  });

  it("sends the entity's image for its services (they have none of their own)", async () => {
    const data = await load('https://cdn/own.png');
    expect(new Set(data.entity?.services?.map((s) => s.image))).toEqual(
      new Set(['https://cdn/iphone.png']),
    );
  });
});

describe('SourceDataService currency', () => {
  it('sends every price of a device page in the shop’s currency', async () => {
    const prisma = {
      node: {
        findFirst: jest.fn((args: { select?: unknown }) =>
          Promise.resolve(
            args.select ? { slug: 'screen', parentId: null } : node,
          ),
        ),
        findMany: jest.fn().mockResolvedValue([]),
      },
      businessProfile: {
        findUnique: () =>
          Promise.resolve({
            name: 'PhoneNeed',
            website: null,
            email: null,
            phone: null,
            bookingUrl: null,
            locale: 'en-GB',
            currency: 'EUR',
          }),
      },
      shopLocation: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    const data = await new SourceDataService(prisma).node('t1', 'n1');
    expect(data.entity?.services?.map((s) => s.currency)).toEqual([
      'EUR',
      'EUR',
      'EUR',
    ]);
    const jsonLd = data.jsonLd as { offers: { priceCurrency: string } };
    expect(jsonLd.offers.priceCurrency).toBe('EUR');
  });
});

describe('SourceDataService.load', () => {
  it('rejects resource types that have no source data', async () => {
    const subject = new SourceDataService({} as PrismaService);
    await expect(subject.load('t1', 'menu', 'm1')).rejects.toThrow(
      'Unknown resource type: menu',
    );
  });
});
