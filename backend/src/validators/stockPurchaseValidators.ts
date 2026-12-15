import { z } from 'zod';
import { isValidUuid } from '../db/repositories/ordersRepo';

const uuidString = (label: string) =>
  z.string().trim().refine((val) => isValidUuid(val), {
    message: `Invalid ${label} identifier.`,
  });

const dateStringRegex = /^\d{4}-\d{2}-\d{2}$/;

export const createStockPurchaseSchema = z.object({
  productId: uuidString('product'),
  supplierId: uuidString('supplier'),
  quantity: z
    .number()
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be greater than 0'),
  unitPriceCents: z
    .number()
    .int('Unit purchase price must be an integer in cents')
    .min(0, 'Unit purchase price must be >= 0'),
  transportCostCents: z
    .number()
    .int('Transport cost must be an integer in cents')
    .min(0, 'Transport cost must be >= 0')
    .default(0),
  purchaseDate: z
    .string()
    .trim()
    .refine((val) => dateStringRegex.test(val) || !Number.isNaN(Date.parse(val)), {
      message: 'Invalid purchase date.',
    })
    .optional(),
  paymentStatus: z.enum(['PAID', 'UNPAID']).default('PAID'),
  notes: z.string().trim().max(500, 'Notes are too long').optional(),
});

export const updateStockPurchaseSchema = z
  .object({
    paymentStatus: z.enum(['PAID', 'UNPAID']).optional(),
    notes: z.string().trim().max(500, 'Notes are too long').optional(),
  })
  .strict()
  .refine((data) => data.paymentStatus !== undefined || data.notes !== undefined, {
    message: 'Only payment status or notes can be updated.',
  });

export const stockPurchaseListQuerySchema = z.object({
  search: z.string().trim().optional(),
  supplierId: z.string().trim().optional(),
  productId: z.string().trim().optional(),
  dateFrom: z
    .string()
    .trim()
    .refine((val) => !val || dateStringRegex.test(val), { message: 'Invalid dateFrom format.' })
    .optional(),
  dateTo: z
    .string()
    .trim()
    .refine((val) => !val || dateStringRegex.test(val), { message: 'Invalid dateTo format.' })
    .optional(),
  sortBy: z.enum(['NEWEST', 'OLDEST', 'HIGHEST_TOTAL']).default('NEWEST'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});
