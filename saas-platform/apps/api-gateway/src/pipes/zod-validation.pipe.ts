import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';
import type { ZodType } from 'zod';

/**
 * Validates and transforms a value with a Zod schema.
 *
 * On failure responds 400 with the same `message: string[]` shape class-validator
 * produces (so existing clients keep working) plus field-level `errors`.
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodType) {}

  transform(value: unknown, metadata?: ArgumentMetadata): unknown {
    const result = this.schema.safeParse(value);
    if (result.success) {
      return result.data;
    }

    // A single @Param is validated as a bare value; name it after the parameter
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.join('.') || metadata?.data || '',
      message: issue.message,
    }));
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: errors.map((e) =>
        e.field ? `${e.field}: ${e.message}` : e.message,
      ),
      errors,
    });
  }
}
