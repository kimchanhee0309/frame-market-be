import { z } from "zod";

export const listFramesQuerySchema = z.object({
  page: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(1000))
    .default(1),

  limit: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(50))
    .default(12),
});

export const frameIdSchema = z.uuid();

export type ListFramesQuery = z.infer<typeof listFramesQuerySchema>;
