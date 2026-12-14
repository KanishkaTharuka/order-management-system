import { z } from 'zod';

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1, 'Supplier name is required').max(120, 'Supplier name is too long'),
  phone: z.string().trim().max(40, 'Phone number is too long').optional(),
  notes: z.string().trim().max(500, 'Notes are too long').optional(),
});

export const updateSupplierSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Supplier name is required')
      .max(120, 'Supplier name is too long')
      .optional(),
    phone: z.string().trim().max(40, 'Phone number is too long').optional(),
    notes: z.string().trim().max(500, 'Notes are too long').optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.phone !== undefined ||
      data.notes !== undefined ||
      data.isActive !== undefined,
    { message: 'At least one field must be provided for update.' },
  );
