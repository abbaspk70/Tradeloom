'use client';

import React, { useRef, useState } from 'react';
import type { ImageFolder } from '@tradeloom/contracts';
import { imageApi } from '@/lib/api';
import { imageFileProblem } from '@/lib/image-upload';
import { useAuth } from '@/contexts/AuthContext';

interface ImageInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  // Where uploads go under the tenant's folder
  folder: ImageFolder;
  // What an empty field means, e.g. that a page then shows its entity's image
  emptyHint?: string;
  // False where the server keeps a pasted address as it is (the chat logo): the hint then
  // does not promise a copy
  copiesPasted?: boolean;
}

/**
 * An image as its address: upload or drop a file (sent straight to Cloudinary), or
 * paste an address, which the server copies to Cloudinary when the record is saved.
 * Empty removes the image.
 */
export function ImageInput({ label, value, onChange, folder, emptyHint, copiesPasted = true }: ImageInputProps) {
  const { getToken } = useAuth();
  const fileInput = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState('');
  // The preview that failed to load (a typo, a page instead of an image)
  const [brokenPreview, setBrokenPreview] = useState('');

  const upload = (file: File) => {
    const problem = imageFileProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    const token = getToken();
    if (!token) {
      setError('Not signed in');
      return;
    }
    setError('');
    setIsUploading(true);
    imageApi
      .upload(token, folder, file)
      .then(onChange)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'The image could not be uploaded'))
      .finally(() => setIsUploading(false));
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) upload(file);
  };

  const showPreview = value.trim() !== '' && brokenPreview !== value;

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={`flex gap-3 items-start rounded-lg border border-dashed p-3 ${
          isDragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300'
        }`}
      >
        <div className="h-16 w-16 flex-shrink-0 overflow-hidden rounded-md bg-gray-100 flex items-center justify-center">
          {showPreview ? (
            <img src={value} alt="" className="h-full w-full object-cover" onError={() => setBrokenPreview(value)} />
          ) : (
            <span className="text-xs text-gray-400">{value.trim() ? 'No preview' : 'No image'}</span>
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <input
            type="url"
            value={value}
            onChange={(e) => {
              setError('');
              onChange(e.target.value);
            }}
            className="block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
            placeholder="Paste an image address, or drop a file here"
            disabled={isUploading}
          />
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={isUploading}
              className="font-medium text-blue-600 hover:text-blue-800 disabled:text-gray-400"
            >
              {isUploading ? 'Uploading…' : 'Upload file'}
            </button>
            {value.trim() !== '' && !isUploading && (
              <button type="button" onClick={() => onChange('')} className="text-gray-500 hover:text-red-600">
                Remove
              </button>
            )}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Choosing the same file again must fire again
                e.target.value = '';
                if (file) upload(file);
              }}
            />
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <p className="text-xs text-gray-500">
            JPG, PNG, WebP, GIF or AVIF up to 10 MB.{copiesPasted && ' A pasted address is copied to your image storage when you save.'}
            {emptyHint && ` ${emptyHint}`}
          </p>
        </div>
      </div>
    </div>
  );
}
