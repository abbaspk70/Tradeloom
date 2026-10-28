import { Body, Param, Query } from '@nestjs/common';
import type { ZodType } from 'zod';
import { ZodValidationPipe } from '../pipes/zod-validation.pipe';

/**
 * @Body() validated by a Zod schema.
 *   create(@ZodBody(CreateXSchema) body: CreateXBody)
 */
export const ZodBody = (schema: ZodType) => Body(new ZodValidationPipe(schema));

/**
 * All query parameters as one object validated by a Zod schema.
 *   findAll(@ZodQuery(ListXQuerySchema) query: ListXQuery)
 */
export const ZodQuery = (schema: ZodType) =>
  Query(new ZodValidationPipe(schema));

/**
 * One path parameter validated by a Zod schema.
 *   findByProvider(@ZodParam('provider', ProviderSchema) provider: Provider)
 */
export const ZodParam = (name: string, schema: ZodType) =>
  Param(name, new ZodValidationPipe(schema));
