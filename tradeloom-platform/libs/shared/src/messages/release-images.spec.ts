import { of, throwError } from 'rxjs';
import type { ClientProxy } from '@nestjs/microservices';
import type { PrismaService } from '../prisma/prisma.service';
import { releaseImages } from './release-images';

const TENANT = '11111111-1111-4111-8111-111111111111';
const base = `https://res.cloudinary.com/tradeloom/image/upload`;
const old = `${base}/v1/${TENANT}/entities/iphone-15.jpg`;

const setup = (uses = 0, deleteFails = false) => {
  const send = jest.fn(() =>
    deleteFails ? throwError(() => new Error('down')) : of(true),
  );
  const count = jest.fn().mockResolvedValue(uses);
  const deps = {
    imageClient: { send } as unknown as ClientProxy,
    prisma: {
      entity: { count },
      node: { count: jest.fn().mockResolvedValue(0) },
    } as unknown as PrismaService,
    logger: { log: jest.fn(), warn: jest.fn() },
    cloudName: 'tradeloom',
  };
  return { deps, send, count };
};

describe('releaseImages', () => {
  it('deletes a released image no entity or page uses', async () => {
    const { deps, send, count } = setup();
    await releaseImages(deps, TENANT, [old]);
    expect(count).toHaveBeenCalledWith({
      where: {
        tenantId: TENANT,
        image: { contains: `/${TENANT}/entities/iphone-15.` },
      },
    });
    expect(send).toHaveBeenCalledWith(
      'image.delete',
      expect.objectContaining({
        tenantId: TENANT,
        publicId: `${TENANT}/entities/iphone-15`,
      }),
    );
  });

  it('keeps an image still in use, or the new image under the same id', async () => {
    const used = setup(1);
    await releaseImages(used.deps, TENANT, [old]);
    expect(used.send).not.toHaveBeenCalled();

    // A pasted address copied under the slug: the new version has the old id
    const replaced = setup();
    await releaseImages(
      replaced.deps,
      TENANT,
      [old],
      [`${base}/v2/${TENANT}/entities/iphone-15.png`],
    );
    expect(replaced.send).not.toHaveBeenCalled();
  });

  it("never deletes what is not the tenant's own image", async () => {
    const { deps, send, count } = setup();
    await releaseImages(deps, TENANT, [
      null,
      'https://shop.example/a.jpg',
      `${base}/v1/22222222-2222-4222-8222-222222222222/entities/a.jpg`,
      `https://res.cloudinary.com/other/image/upload/v1/${TENANT}/entities/a.jpg`,
    ]);
    expect(count).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('logs a failed delete instead of failing the write', async () => {
    const { deps } = setup(0, true);
    await expect(releaseImages(deps, TENANT, [old])).resolves.toBeUndefined();
    expect(deps.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'image_release_failed' }),
    );
  });
});
