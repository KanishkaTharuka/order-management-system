import { z } from 'zod';
import {
  CALL_OUTCOMES,
  ORDER_PRIORITIES,
  ORDER_SORT_OPTIONS,
  ORDER_STATUSES,
  RETURN_CONDITIONS,
} from '@privateprofit/shared';

export const orderListQuerySchema = z.object({
  search: z.string().trim().optional().default(''),
  status: z.enum([...ORDER_STATUSES, 'ALL']).optional().default('ALL'),
  returnCondition: z.enum([...RETURN_CONDITIONS, 'ALL']).optional().default('ALL'),
  priority: z.enum([...ORDER_PRIORITIES, 'ALL']).optional().default('ALL'),
  province: z.string().trim().optional().default(''),
  district: z.string().trim().optional().default(''),
  city: z.string().trim().optional().default(''),
  product: z.string().trim().optional().default(''),
  dateFrom: z.string().trim().optional().default(''),
  dateTo: z.string().trim().optional().default(''),
  sortBy: z.enum(ORDER_SORT_OPTIONS).optional().default('NEWEST'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export const createOrderSchema = z.object({
  orderId: z.string().trim().min(1, 'Order ID is required').max(100),
  customerName: z.string().trim().min(2, 'Customer name is required').max(160),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Phone number must be 7-20 valid characters'),
  secondaryPhoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{0,20}$/, 'Secondary phone number format invalid')
    .optional(),
  address: z.string().trim().min(3, 'Address is required').max(400),
  province: z.string().trim().min(1, 'Province is required').max(100),
  district: z.string().trim().min(1, 'District is required').max(100),
  city: z.string().trim().min(1, 'City is required').max(100),
  product: z.string().trim().min(1, 'Product is required').max(200),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1').max(10000),
  orderAmount: z.coerce.number().min(0, 'Order amount cannot be negative').max(100000000),
  priority: z.enum(ORDER_PRIORITIES).optional().default('MEDIUM'),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const updateOrderSchema = z.object({
  expectedVersion: z.coerce.number().int().min(1).optional(),
  customerName: z.string().trim().min(2).max(160).optional(),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Phone number must be 7-20 valid characters')
    .optional(),
  secondaryPhoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{0,20}$/, 'Secondary phone number format invalid')
    .optional(),
  address: z.string().trim().min(3).max(400).optional(),
  province: z.string().trim().min(1).max(100).optional(),
  district: z.string().trim().min(1).max(100).optional(),
  city: z.string().trim().min(1).max(100).optional(),
  product: z.string().trim().min(1).max(200).optional(),
  quantity: z.coerce.number().int().min(1).max(10000).optional(),
  orderAmount: z.coerce.number().min(0).max(100000000).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  priority: z.enum(ORDER_PRIORITIES).optional(),
  callOutcome: z.enum(CALL_OUTCOMES).optional(),
  notes: z.string().trim().max(1000).optional(),
  cancellationReason: z.string().trim().max(500).optional(),
});

export const createLocationSchema = z.object({
  province: z.string().trim().min(2).max(100),
  district: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
});

export const updateLocationSchema = z.object({
  isActive: z.boolean(),
});

export const returnOrderSchema = z.object({
  condition: z.enum(RETURN_CONDITIONS),
  returnCourierFeeCents: z
    .number()
    .int('Return courier fee must be an integer in cents')
    .min(0, 'Return courier fee cannot be negative'),
  note: z.string().trim().max(500, 'Note cannot exceed 500 characters').optional(),
  expectedVersion: z.coerce.number().int().min(1).optional(),
});
