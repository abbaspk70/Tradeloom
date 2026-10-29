import { Prisma, PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { getErrorMessage, getErrorStack } from './error-message';

// Shape of a real Prisma validation error message (errorFormat 'minimal')
const PRISMA_MESSAGE = [
  'Invalid `prisma.user.findFirst()` invocation:',
  '',
  '{',
  '  where: {',
  '    email: "leak-me@example.com",',
  '    firstName: 123',
  '               ~~~',
  '  }',
  '}',
  '',
  'Argument `firstName`: Invalid value provided. Expected String, provided Int.',
].join('\n');

describe('getErrorMessage', () => {
  it('returns the message of an Error or message-bearing object', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage({ message: 'rejected', http_code: 400 })).toBe(
      'rejected',
    );
  });

  it('falls back for values without a message', () => {
    expect(getErrorMessage('x')).toBe('Unknown error');
    expect(getErrorMessage(new Error(''), 'fallback')).toBe('fallback');
  });

  it('drops the rendered query (with values) from Prisma errors', () => {
    const errors = [
      new Prisma.PrismaClientValidationError(PRISMA_MESSAGE, {
        clientVersion: 'test',
      }),
      new Prisma.PrismaClientKnownRequestError(PRISMA_MESSAGE, {
        code: 'P2000',
        clientVersion: 'test',
      }),
    ];
    for (const error of errors) {
      const message = getErrorMessage(error);
      expect(message).not.toContain('leak-me@example.com');
      expect(message).toBe(
        'Invalid `prisma.user.findFirst()` invocation: Argument `firstName`: Invalid value provided. Expected String, provided Int.',
      );
    }
  });

  it('drops query values from a real Prisma validation error', async () => {
    // Validation fails before any connection is made, so no database is needed
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: 'postgresql://unused@127.0.0.1:1/unused',
      }),
    });
    const error: unknown = await prisma.user
      .findFirst({
        where: {
          email: 'leak-me@example.com',
          firstName: 123 as unknown as string,
        },
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Prisma.PrismaClientValidationError);
    expect((error as Error).message).toContain('leak-me@example.com');
    expect(getErrorMessage(error)).not.toContain('leak-me@example.com');
    expect(getErrorMessage(error)).toMatch(/Argument .firstName./);
    expect(getErrorStack(error)).not.toContain('leak-me@example.com');
  });

  it('keeps short Prisma messages intact', () => {
    const error = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`slug`)',
      { code: 'P2002', clientVersion: 'test' },
    );
    expect(getErrorMessage(error)).toBe(
      'Unique constraint failed on the fields: (`slug`)',
    );
  });
});

describe('getErrorStack', () => {
  it('returns only the frames, not the message', () => {
    const error = new Prisma.PrismaClientValidationError(PRISMA_MESSAGE, {
      clientVersion: 'test',
    });
    const stack = getErrorStack(error);
    expect(stack).toMatch(/^\s+at /);
    expect(stack).not.toContain('leak-me@example.com');
  });

  it('is undefined for non-errors', () => {
    expect(getErrorStack('x')).toBeUndefined();
  });
});
