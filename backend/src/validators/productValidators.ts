import { z } from 'zod';

export const createProductSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(120, 'Product name is too long'),
  costPriceCents: z
    .number()
    .int('Cost price must be an integer in cents')
    .min(0, 'Cost price must be >= 0')
    .optional()
    .default(0),
  sellingPriceCents: z
    .number()
    .int('Selling price must be an integer in cents')
    .min(0, 'Selling price must be >= 0')
    .optional()
    .default(0),
  stockQuantity: z
    .number()
    .int('Stock quantity must be a whole number')
    .min(0, 'Stock quantity must be >= 0')
    .optional()
    .default(0),
});

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(1, 'Product name is required').max(120, 'Product name is too long').optional(),
    costPriceCents: z
      .number()
      .int('Cost price must be an integer in cents')
      .min(0, 'Cost price must be >= 0')
      .optional(),
    sellingPriceCents: z
      .number()
      .int('Selling price must be an integer in cents')
      .min(0, 'Selling price must be >= 0')
      .optional(),
    stockQuantity: z
      .number()
      .int('Stock quantity must be a whole number')
      .min(0, 'Stock quantity must be >= 0')
      .optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.costPriceCents !== undefined ||
      data.sellingPriceCents !== undefined ||
      data.stockQuantity !== undefined,
    { message: 'At least one field must be provided for update.' },
  );
