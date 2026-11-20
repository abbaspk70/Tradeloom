'use client';

import React, { useState } from 'react';
import { imageThumbnail } from '@/lib/image-upload';

interface ThumbnailProps {
  src: string;
  alt: string;
  // The box it is shown in, in CSS pixels (the image is requested at twice that)
  size: number;
  className?: string;
}

/**
 * A record's image in a list or a details header: a small Cloudinary version instead
 * of the full file. Falls back to the full address if Cloudinary refuses the small
 * one (e.g. an account that only allows named transformations).
 */
export function Thumbnail({ src, alt, size, className }: ThumbnailProps) {
  // The address that failed as a thumbnail; then the original is shown
  const [failedSrc, setFailedSrc] = useState('');
  const small = imageThumbnail(src, size);
  const shown = failedSrc === src ? src : small;
  return (
    <img
      src={shown}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      className={className}
      onError={() => {
        if (shown !== src) setFailedSrc(src);
      }}
    />
  );
}
