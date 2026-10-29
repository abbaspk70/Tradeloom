/** An image stored in Cloudinary, as returned by image-service upload and info. */
export interface UploadedImage {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
}
