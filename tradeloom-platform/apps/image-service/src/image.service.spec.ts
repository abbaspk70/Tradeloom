import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as CloudinaryAPI, UploadApiOptions } from 'cloudinary';
import { ImageService } from './image.service';

jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    utils: { api_sign_request: jest.fn(() => 'signed') },
    uploader: { upload: jest.fn(), destroy: jest.fn() },
    api: { resource: jest.fn() },
  },
}));

const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER_TENANT = '22222222-2222-4222-8222-222222222222';

describe('ImageService', () => {
  const cloudinary = jest.mocked(CloudinaryAPI);
  const service = new ImageService({
    get: jest.fn(),
  } as unknown as ConfigService);

  beforeEach(() => jest.clearAllMocks());

  it('uploads under the tenant folder', async () => {
    cloudinary.uploader.upload.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/x.jpg',
      public_id: `${TENANT}/entities/chair`,
    } as never);

    await service.uploadFromUrl(
      TENANT,
      'https://example.com/chair.jpg',
      'entities',
    );
    await service.uploadFromUrl(TENANT, 'https://example.com/chair.jpg');

    const folders = cloudinary.uploader.upload.mock.calls.map(
      (call) => (call[1] as UploadApiOptions | undefined)?.folder,
    );
    expect(folders).toEqual([`${TENANT}/entities`, TENANT]);
  });

  it.each([
    ['another tenant', `${OTHER_TENANT}/entities/chair`],
    ['no tenant prefix', 'entities/chair'],
    ['a tenant id only as a later segment', `entities/${TENANT}/chair`],
    ['a parent-directory segment', `${TENANT}/../${OTHER_TENANT}/chair`],
  ])('does not delete or read an image with %s', async (_, publicId) => {
    await expect(service.deleteByPublicId(TENANT, publicId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.getImageInfo(TENANT, publicId)).rejects.toThrow(
      NotFoundException,
    );
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
    expect(cloudinary.api.resource).not.toHaveBeenCalled();
  });

  it("deletes and reads the tenant's own image", async () => {
    cloudinary.uploader.destroy.mockResolvedValue({ result: 'ok' });
    cloudinary.api.resource.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/x.jpg',
      public_id: `${TENANT}/entities/chair`,
    });

    await expect(
      service.deleteByPublicId(TENANT, `${TENANT}/entities/chair`),
    ).resolves.toBe(true);
    await expect(
      service.getImageInfo(TENANT, `${TENANT}/entities/chair`),
    ).resolves.toMatchObject({ publicId: `${TENANT}/entities/chair` });
  });

  describe('signUpload', () => {
    const configured = new ImageService({
      get: (key: string) =>
        ({
          CLOUDINARY_CLOUD_NAME: 'tradeloom',
          CLOUDINARY_API_KEY: 'key',
          CLOUDINARY_API_SECRET: 'secret',
        })[key],
    } as unknown as ConfigService);

    it("signs an upload into the tenant's folder, images only", () => {
      const signed = configured.signUpload(TENANT, 'entities');
      expect(signed).toEqual({
        uploadUrl: 'https://api.cloudinary.com/v1_1/tradeloom/image/upload',
        apiKey: 'key',
        timestamp: expect.any(Number) as number,
        signature: 'signed',
        folder: `${TENANT}/entities`,
        allowedFormats: 'jpg,jpeg,png,webp,gif,avif',
      });
      // The secret signs; it is never part of the answer
      expect(cloudinary.utils.api_sign_request).toHaveBeenCalledWith(
        {
          timestamp: signed.timestamp,
          folder: `${TENANT}/entities`,
          allowed_formats: 'jpg,jpeg,png,webp,gif,avif',
        },
        'secret',
      );
      expect(JSON.stringify(signed)).not.toContain('secret');
    });

    it('says uploads are not set up without an account', () => {
      expect(() => service.signUpload(TENANT, 'nodes')).toThrow(
        'Image uploads are not set up',
      );
    });
  });
});
