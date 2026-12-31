import { EMPTY_OPERATOR_PROFILE } from '@app/shared';
import type { PrismaService } from '@app/shared';
import { OperatorProfileService } from './operator-profile.service';

describe('OperatorProfileService', () => {
  const upsert = jest.fn();
  const findUniqueOrThrow = jest.fn();
  const prisma = {
    operatorProfile: { upsert, findUniqueOrThrow },
  } as unknown as PrismaService;
  const service = new OperatorProfileService(prisma);

  beforeEach(() => jest.clearAllMocks());

  it('reads the one row', async () => {
    findUniqueOrThrow.mockResolvedValue(EMPTY_OPERATOR_PROFILE);
    await expect(service.get()).resolves.toEqual(EMPTY_OPERATOR_PROFILE);
    expect(findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 1 } }),
    );
  });

  it('saves every field, clearing the ones left out', async () => {
    upsert.mockImplementation(({ update }) => Promise.resolve(update));
    const saved = await service.save({
      legalName: 'Exempel AB',
      termsUrl: 'https://example.test/villkor',
    });
    expect(saved).toEqual({
      ...EMPTY_OPERATOR_PROFILE,
      legalName: 'Exempel AB',
      termsUrl: 'https://example.test/villkor',
    });
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { id: 1, ...saved } }),
    );
  });
});
