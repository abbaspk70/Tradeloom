import { of, throwError } from 'rxjs';
import type { ClientProxy } from '@nestjs/microservices';
import { MESSAGE_PATTERNS } from '../constants';
import { queueImageUpload } from './queue-image-upload';

describe('queueImageUpload', () => {
  const job = {
    tenantId: 't1',
    resourceType: 'node' as const,
    resourceId: 'n1',
    folder: 'nodes',
    publicId: 'laga-iphone',
  };
  const setup = (reply = of({ queued: true })) => {
    const client = { send: jest.fn(() => reply) };
    const logger = { warn: jest.fn() };
    return { client, logger, imageClient: client as unknown as ClientProxy };
  };

  it('queues an external image for upload', async () => {
    const { client, logger, imageClient } = setup();
    queueImageUpload(imageClient, logger, {
      ...job,
      sourceUrl: 'https://shop.example/a.jpg',
    });
    await new Promise((r) => setImmediate(r));

    expect(client.send).toHaveBeenCalledWith(
      MESSAGE_PATTERNS.IMAGE_QUEUE_UPLOAD,
      expect.objectContaining({
        ...job,
        sourceUrl: 'https://shop.example/a.jpg',
      }),
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('does nothing for an empty URL or one already on Cloudinary', () => {
    const { client, logger, imageClient } = setup();
    for (const sourceUrl of [
      null,
      undefined,
      '  ',
      'https://res.cloudinary.com/x/a.jpg',
    ]) {
      queueImageUpload(imageClient, logger, { ...job, sourceUrl });
    }
    expect(client.send).not.toHaveBeenCalled();
  });

  it('logs a failure to queue instead of throwing', async () => {
    const { logger, imageClient } = setup(
      throwError(() => new Error('image-service down')),
    );
    expect(() =>
      queueImageUpload(imageClient, logger, {
        ...job,
        sourceUrl: 'https://shop.example/a.jpg',
      }),
    ).not.toThrow();
    await new Promise((r) => setImmediate(r));
    expect(logger.warn).toHaveBeenCalledWith(
      'Failed to queue image upload for node n1: image-service down',
    );
  });
});
