import {
  CreateShopLocationSchema,
  OpeningHoursSchema,
  UpdateShopLocationSchema,
} from './shop-location.contracts';

const odengatan = {
  name: 'PhoneNeed Odengatan',
  street: 'Odengatan 27',
  district: 'Vasastan',
  postalCode: '113 51',
  city: 'Stockholm',
  phone: '0736350983',
  openingHours: {
    monday: [{ opens: '10:00', closes: '18:00' }],
    saturday: [{ opens: '11:00', closes: '16:00' }],
    sunday: [],
  },
};

describe('OpeningHoursSchema', () => {
  it('takes open periods per weekday; a day left out or empty is closed', () => {
    expect(OpeningHoursSchema.parse(odengatan.openingHours)).toEqual(
      odengatan.openingHours,
    );
    expect(
      OpeningHoursSchema.parse({
        friday: [
          { opens: '09:00', closes: '12:00' },
          { opens: '13:00', closes: '18:00' },
        ],
      }).friday,
    ).toHaveLength(2);
  });

  it('refuses unknown days, bad times and a period that closes before it opens', () => {
    for (const hours of [
      { funday: [] },
      { monday: [{ opens: '10', closes: '18:00' }] },
      { monday: [{ opens: '24:00', closes: '24:30' }] },
      { monday: [{ opens: '18:00', closes: '10:00' }] },
    ]) {
      expect(OpeningHoursSchema.safeParse(hours).success).toBe(false);
    }
  });
});

describe('CreateShopLocationSchema', () => {
  it('needs a name and an address; country, hours and slug are optional', () => {
    expect(CreateShopLocationSchema.parse(odengatan)).toEqual(odengatan);
    const { street: _street, ...noStreet } = odengatan;
    expect(CreateShopLocationSchema.safeParse(noStreet).success).toBe(false);
    expect(
      CreateShopLocationSchema.safeParse({ ...odengatan, country: 'Sweden' })
        .success,
    ).toBe(false);
  });
});

describe('UpdateShopLocationSchema', () => {
  it('changes what is sent; null clears the optional fields only', () => {
    expect(
      UpdateShopLocationSchema.parse({ district: null, name: null }),
    ).toEqual({ district: null, name: undefined });
  });
});
