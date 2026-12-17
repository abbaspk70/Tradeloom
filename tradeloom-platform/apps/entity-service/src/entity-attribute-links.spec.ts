import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { refuseSeveralValues } from './entity-attribute-links';

const TENANT = 't1';

const db = (links: Array<{ label: string; id: string; name: string }>) => {
  const findMany = jest.fn().mockResolvedValue(
    links.map(({ label, id, name }) => ({
      attributeValue: { label, attribute: { id, name } },
    })),
  );
  return {
    client: {
      entityAttributeValue: { findMany },
    } as unknown as Prisma.TransactionClient,
    findMany,
  };
};

describe('refuseSeveralValues', () => {
  it('reads only the entity’s values of one-value attributes in the tenant', async () => {
    const { client, findMany } = db([
      { label: 'Smartphone', id: 'a1', name: 'Enhetstyp' },
    ]);
    await refuseSeveralValues(client, TENANT, 'e1');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: TENANT,
          entityId: 'e1',
          attributeValue: { attribute: { singleValue: true } },
        },
      }),
    );
  });

  it('refuses two values of one such attribute, naming them', async () => {
    const { client } = db([
      { label: 'Smartphone', id: 'a1', name: 'Enhetstyp' },
      { label: 'Tablet', id: 'a1', name: 'Enhetstyp' },
      { label: 'Face ID', id: 'a2', name: 'Biometri' },
    ]);
    const refused = refuseSeveralValues(client, TENANT, 'e1');
    await expect(refused).rejects.toBeInstanceOf(BadRequestException);
    await expect(refused).rejects.toThrow(
      '"Enhetstyp" takes one value per entity (given: Smartphone, Tablet)',
    );
  });
});
