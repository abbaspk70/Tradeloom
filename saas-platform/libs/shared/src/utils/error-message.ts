/**
 * Extract a message from an unknown thrown value, safe to log and store.
 * Handles Error instances and plain objects with a string `message`
 * (e.g. Cloudinary rejects with `{ message, http_code }`).
 */
export function getErrorMessage(
  error: unknown,
  fallback = 'Unknown error',
): string {
  if (error instanceof Error && error.message) {
    return isPrismaError(error)
      ? withoutPrismaQuery(error.message)
      : error.message;
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message } = error;
    if (typeof message === 'string' && message) {
      return message;
    }
  }
  return fallback;
}

/**
 * The stack frames of an error without its message line(s), for
 * `logger.error(message, stack)`: `error.stack` starts with the raw message,
 * which for Prisma errors contains query values.
 */
export function getErrorStack(error: unknown): string | undefined {
  if (!(error instanceof Error) || !error.stack) {
    return undefined;
  }
  return error.stack
    .split('\n')
    .filter((line) => line.trimStart().startsWith('at '))
    .join('\n');
}

function isPrismaError(error: Error): boolean {
  return error.name.startsWith('PrismaClient');
}

// Prisma renders the whole query, argument values included (emails, password
// hashes, tokens), between the first line (which call failed) and the last
// (what was wrong). Keep only those two.
function withoutPrismaQuery(message: string): string {
  const lines = message
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 2
    ? `${lines[0]} ${lines[lines.length - 1]}`
    : lines.join(' ');
}
