import { z } from 'zod';

// GET /entities/tree, GET /nodes/tree
export const TreeQuerySchema = z.object({
  rootId: z.uuid().optional(),
});
export type TreeQuery = z.infer<typeof TreeQuerySchema>;
