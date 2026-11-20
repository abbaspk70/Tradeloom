import { BadRequestException } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import type { ClientProxy } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '../constants';
import {
  copyImageToCloudinary,
  imageToSave,
  queueImageUpload,
} from './queue-image-upload';

const CLOUDINARY =
  'https://res.cloudinary.com/demo/image/upload/v2/t1/nodes/laga-iphone.jpg';
const target = { tenantId: 't1', folder: 'nodes', publicId: 'laga-iphone' };

const clientReplying = (reply: unknown) => {
  const client = { send: jest.fn(() => reply) };
  return { client, imageClient: client as unknown as ClientProxy };
};

describe('queueImageUpload', () => {
  const job = {
    ...target,
    resourceType: 'node' as const,
    resourceId: 'n1',
    sourceUrl: 'https://shop.example/a.jpg',
    expectedImage: null,
  };

  it('queues the copy with the image it may replace', async () => {
    const { client, imageClient } = clientReplying(of({ queued: true }));
    const logger = { warn: jest.fn() };
    queueImageUpload(imageClient, logger, job);
    await new Promise((r) => setImmediate(r));

    expect(client.send).toHaveBeenCalledWith(
      MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD,
      expect.objectContaining(job),
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('logs a failure to queue instead of throwing', async () => {
    const { imageClient } = clientReplying(
      throwError(() => new Error('image-service down')),
    );
    const logger = { warn: jest.fn() };
    expect(() => queueImageUpload(imageClient, logger, job)).not.toThrow();
    await new Promise((r) => setImmediate(r));
    expect(logger.warn).toHaveBeenCalledWith(
      'Failed to queue image upload for node n1: image-service down',
    );
  });
});

describe('copyImageToCloudinary', () => {
  it("returns the copy's address", async () => {
    const { client, imageClient } = clientReplying(of({ url: CLOUDINARY }));
    await expect(
      copyImageToCloudinary(imageClient, {
        ...target,
        sourceUrl: 'https://shop.example/a.jpg',
      }),
    ).resolves.toBe(CLOUDINARY);
    expect(client.send).toHaveBeenCalledWith(
      MESSAGE_PATTERNS.IMAGE_UPLOAD_FROM_URL,
      expect.objectContaining({
        ...target,
        sourceUrl: 'https://shop.example/a.jpg',
      }),
    );
  });

  it('is a 400 naming the address when the copy fails', async () => {
    // How an image-service error arrives over TCP
    const { imageClient } = clientReplying(
      throwError(() => ({ status: 400, message: 'Resource not found' })),
    );
    const copy = copyImageToCloudinary(imageClient, {
      ...target,
      sourceUrl: 'https://shop.example/missing.jpg',
    });
    await expect(copy).rejects.toBeInstanceOf(BadRequestException);
    await expect(copy).rejects.toThrow(
      'The image https://shop.example/missing.jpg could not be copied: Resource not found',
    );
  });
});

describe('imageToSave', () => {
  // The tenant's own images, as isTenantImage decides
  const isOwn = (url: string) => url === CLOUDINARY;

  it('leaves the column alone, clears, stores or copies', async () => {
    const { client, imageClient } = clientReplying(of({ url: CLOUDINARY }));
    await expect(
      imageToSave(imageClient, undefined, CLOUDINARY, target, isOwn),
    ).resolves.toBeUndefined();
    await expect(
      imageToSave(imageClient, '', CLOUDINARY, target, isOwn),
    ).resolves.toBeNull();
    await expect(
      imageToSave(imageClient, CLOUDINARY, null, target, isOwn),
    ).resolves.toBe(CLOUDINARY);
    expect(client.send).not.toHaveBeenCalled();

    await expect(
      imageToSave(
        imageClient,
        'https://shop.example/a.jpg',
        null,
        target,
        isOwn,
      ),
    ).resolves.toBe(CLOUDINARY);
    expect(client.send).toHaveBeenCalledTimes(1);
  });
});
