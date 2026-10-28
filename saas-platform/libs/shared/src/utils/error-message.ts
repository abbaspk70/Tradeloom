/**
 * Extract a message from an unknown thrown value.
 * Handles Error instances and plain objects with a string `message`
 * (e.g. Cloudinary rejects with `{ message, http_code }`).
 */
export function getErrorMessage(
  error: unknown,
  fallback = 'Unknown error',
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message } = error as { message: unknown };
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  return fallback;
}
