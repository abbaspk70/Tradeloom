import { EntityAttributeValuesQuerySchema } from './entity.contracts';

describe('EntityAttributeValuesQuerySchema', () => {
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  it('takes up to 100 comma-separated entity ids', () => {
    expect(
      EntityAttributeValuesQuerySchema.parse({
        entityIds: `${id(1)},${id(2)}`,
      }),
    ).toEqual({ entityIds: [id(1), id(2)] });
    const hundred = Array.from({ length: 100 }, (_, n) => id(n)).join(',');
    expect(
      EntityAttributeValuesQuerySchema.safeParse({ entityIds: hundred })
        .success,
    ).toBe(true);
  });

  it('refuses none, more than 100, or a value that is no id', () => {
    const many = Array.from({ length: 101 }, (_, n) => id(n)).join(',');
    for (const entityIds of [undefined, '', many, 'abc']) {
      expect(
        EntityAttributeValuesQuerySchema.safeParse({ entityIds }).success,
      ).toBe(false);
    }
  });
});
