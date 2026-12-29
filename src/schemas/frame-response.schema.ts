import { z } from "zod";

export const frameSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  price: z.number().int().nonnegative(),
  previewImageUrl: z.string().nullable(),
  backgroundColor: z.string(),
  createdAt: z.iso.datetime(),
  creator: z.object({
    id: z.uuid(),
    displayName: z.string(),
  }),
});

export const frameDetailSchema = frameSummarySchema.extend({
  description: z.string(),
  layout: z.enum(["VERTICAL_FOUR_CUT"]),
});

export const frameListResponseSchema = z.object({
  items: z.array(frameSummarySchema),
  pagination: z.object({
    page: z.number().int().min(1).max(1000),
    limit: z.number().int().min(1).max(50),
    hasNext: z.boolean(),
  }),
});
