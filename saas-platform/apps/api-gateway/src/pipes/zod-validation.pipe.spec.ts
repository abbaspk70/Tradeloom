import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(
    z.strictObject({
      name: z.string().min(1),
      count: z.coerce.number().int().default(1),
    }),
  );

  it('returns the parsed value with coercion and defaults applied', () => {
    expect(pipe.transform({ name: 'a' })).toEqual({ name: 'a', count: 1 });
    expect(pipe.transform({ name: 'a', count: '3' })).toEqual({
      name: 'a',
      count: 3,
    });
  });

  it('throws 400 with class-validator-style messages and field-level errors', () => {
    let response: unknown;
    try {
      pipe.transform({ name: '', extra: true });
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      response = (error as BadRequestException).getResponse();
    }

    const { statusCode, error, errors, message } = response as {
      statusCode: number;
      error: string;
      errors: Array<{ field: string; message: string }>;
      message: string[];
    };
    expect(statusCode).toBe(400);
    expect(error).toBe('Bad Request');
    // '' is the root path, used for the unrecognized-key issue
    expect(errors.map((e) => e.field).sort()).toEqual(['', 'name']);
    expect(message.some((m) => m.startsWith('name: '))).toBe(true);
    expect(message.some((m) => m.includes('extra'))).toBe(true);
  });

  it('names a single path parameter in the error', () => {
    const paramPipe = new ZodValidationPipe(z.enum(['shopify', 'woocommerce']));
    let response: unknown;
    try {
      paramPipe.transform('magento', { type: 'param', data: 'provider' });
    } catch (error) {
      response = (error as BadRequestException).getResponse();
    }
    const { errors } = response as { errors: Array<{ field: string }> };
    expect(errors[0].field).toBe('provider');
  });
});
