import { useCallback } from 'react';
import { useTranslations } from 'use-intl';
import { CsvFileError } from './cells';

/**
 * The text of an error from reading or importing a CSV file: a file problem in the reader's
 * language (`csvErrors`), otherwise the error's own message (the API's is translated already),
 * otherwise the fallback
 */
export function useCsvErrorText() {
  const t = useTranslations('csvErrors');
  return useCallback(
    (error: unknown, fallback: string) =>
      error instanceof CsvFileError
        ? t(error.key, error.values)
        : error instanceof Error && error.message
          ? error.message
          : fallback,
    [t],
  );
}
