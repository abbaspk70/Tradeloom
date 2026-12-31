'use client';

import { ImageIcon, Upload, X } from 'lucide-react';
import * as React from 'react';
import { useTranslations } from 'use-intl';
import { cn } from '@/lib/cn';
import { IMAGE_UPLOAD_MAX_MEGABYTES, imageFileProblem } from '@/lib/image-upload';
import { Button } from './button';
import { Input } from './input';

interface ImageFieldProps extends Omit<React.ComponentProps<'input'>, 'value' | 'onChange' | 'type'> {
  value: string;
  onChange: (value: string) => void;
  /** Sends a file and answers its address (the screen's upload, e.g. imageApi.upload with its folder) */
  upload: (file: File) => Promise<string>;
  /** Whether a pasted address is copied to the shop's image storage on save (the chat logo's is not) */
  copiesPasted?: boolean;
}

/**
 * An image as its address (ui-rules.md → 5): a preview, the address to paste, Upload (or drop a
 * file on it) and Remove. Inside a FormItem the field's id, help and error go to the address
 * field. Empty removes the image.
 */
export function ImageField({ value, onChange, upload, copiesPasted = true, className, disabled, ...inputProps }: ImageFieldProps) {
  const t = useTranslations('ui.image');
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState('');
  // The address whose preview failed to load (a typo, a page instead of an image)
  const [broken, setBroken] = React.useState('');

  const send = (file: File) => {
    const problem = imageFileProblem(file);
    if (problem) {
      setError(t(problem.key, problem.values));
      return;
    }
    setError('');
    setUploading(true);
    upload(file)
      .then(onChange)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : t('uploadFailed')))
      .finally(() => setUploading(false));
  };

  const address = value.trim();
  return (
    <div
      data-slot="image-field"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) send(file);
      }}
      className={cn('flex items-start gap-3 rounded-lg border border-dashed border-input p-3 font-sans', dragging && 'border-ring bg-accent', className)}
    >
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-center text-xs text-muted-foreground">
        {address && broken !== value ? (
          <img src={address} alt="" className="size-full object-cover" onError={() => setBroken(value)} />
        ) : address ? (
          t('noPreview')
        ) : (
          <ImageIcon className="size-5" aria-label={t('none')} />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Input
          type="url"
          value={value}
          placeholder={t('placeholder')}
          disabled={disabled || uploading}
          onChange={(event) => {
            setError('');
            onChange(event.target.value);
          }}
          {...inputProps}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" loading={uploading} disabled={disabled} onClick={() => fileInput.current?.click()}>
            <Upload aria-hidden="true" />
            {uploading ? t('uploading') : t('upload')}
          </Button>
          {address && !uploading && (
            <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => onChange('')}>
              <X aria-hidden="true" />
              {t('remove')}
            </Button>
          )}
          <input
            ref={fileInput}
            type="file"
            tabIndex={-1}
            aria-hidden="true"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Choosing the same file again must fire again
              event.target.value = '';
              if (file) send(file);
            }}
          />
        </div>
        {error && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {t('formats', { max: IMAGE_UPLOAD_MAX_MEGABYTES })}
          {copiesPasted && ` ${t('copied')}`}
        </p>
      </div>
    </div>
  );
}
