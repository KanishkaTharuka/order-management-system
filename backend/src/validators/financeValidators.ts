import { z } from 'zod';

const dateStringRegex = /^\d{4}-\d{2}-\d{2}$/;

export const createFinanceCategorySchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  name: z.string().trim().min(1, 'Category name is required').max(60, 'Category name is too long'),
});

export const updateFinanceCategorySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Category name is required')
      .max(60, 'Category name is too long')
      .optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => data.name !== undefined || data.isActive !== undefined, {
    message: 'At least one field must be provided.',
  });

export const createFinanceEntrySchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  date: z.string().trim().regex(dateStringRegex, 'Date must be in YYYY-MM-DD format'),
  amountCents: z
    .number()
    .int('Amount must be an integer in cents')
    .min(1, 'Amount must be greater than 0'),
  category: z.string().trim().min(1, 'Category is required').max(60),
  note: z.string().trim().max(500, 'Note is too long').optional(),
});

export const updateFinanceEntrySchema = z
  .object({
    date: z.string().trim().regex(dateStringRegex, 'Date must be in YYYY-MM-DD format').optional(),
    amountCents: z
      .number()
      .int('Amount must be an integer in cents')
      .min(1, 'Amount must be greater than 0')
      .optional(),
    category: z.string().trim().min(1, 'Category is required').max(60).optional(),
    note: z.string().trim().max(500, 'Note is too long').optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.date !== undefined ||
      data.amountCents !== undefined ||
      data.category !== undefined ||
      data.note !== undefined,
    { message: 'At least one field must be provided.' },
  );

export const financeEntryListQuerySchema = z.object({
  type: z.enum(['INCOME', 'EXPENSE']),
  search: z.string().trim().optional(),
  category: z.string().trim().optional(),
  source: z.enum(['MANUAL', 'AD_AUTO', 'ORDER_DISPATCH', 'ORDER_RETURN']).optional(),
  dateFrom: z
    .string()
    .trim()
    .refine((val) => !val || dateStringRegex.test(val), { message: 'Invalid dateFrom.' })
    .optional(),
  dateTo: z
    .string()
    .trim()
    .refine((val) => !val || dateStringRegex.test(val), { message: 'Invalid dateTo.' })
    .optional(),
  sortBy: z.enum(['NEWEST', 'OLDEST', 'HIGHEST_AMOUNT']).default('NEWEST'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

export const upsertAdSpendRuleSchema = z.object({
  dailyAmountCents: z
    .number()
    .int('Daily amount must be an integer in cents')
    .min(0, 'Daily amount must be >= 0'),
  startDate: z.string().trim().regex(dateStringRegex, 'Start date must be in YYYY-MM-DD format'),
  isActive: z.boolean(),
  note: z.string().trim().max(500, 'Note is too long').optional(),
});

export const createAdCampaignSchema = z
  .object({
    campaignName: z
      .string()
      .trim()
      .min(1, 'Campaign name is required')
      .max(120, 'Campaign name is too long'),
    totalBudgetCents: z
      .number()
      .int('Total budget must be an integer in cents')
      .min(1, 'Total budget must be > 0'),
    days: z.number().int('Number of days must be a whole number').min(1, 'Days must be >= 1'),
    startDate: z
      .string()
      .trim()
      .refine(isValidCalendarDate, { message: 'Start date must be a valid YYYY-MM-DD date' }),
    isActive: z.boolean().default(true),
    note: z.string().trim().max(500, 'Note is too long').optional(),
  })
  .refine((data) => data.totalBudgetCents >= data.days, {
    message: 'Total budget must be at least 1 cent per day',
    path: ['totalBudgetCents'],
  });

export const updateAdCampaignSchema = createAdCampaignSchema;

export const upsertFinanceSettingsSchema = z.object({
  packagingCostCents: z
    .number()
    .int('Packaging cost must be an integer in cents')
    .min(0, 'Packaging cost must be >= 0'),
  shippingFeeCents: z
    .number()
    .int('Shipping fee must be an integer in cents')
    .min(0, 'Shipping fee must be >= 0'),
  lowStockThreshold: z
    .number()
    .int('Low stock alert level must be an integer')
    .min(0, 'Low stock alert level must be >= 0')
    .optional(),
});

function isValidCalendarDate(dateStr: string): boolean {
  if (!dateStringRegex.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export const financeReportQuerySchema = z
  .object({
    dateFrom: z
      .string({ required_error: 'dateFrom is required' })
      .trim()
      .refine(isValidCalendarDate, { message: 'dateFrom must be a valid YYYY-MM-DD date' }),
    dateTo: z
      .string({ required_error: 'dateTo is required' })
      .trim()
      .refine(isValidCalendarDate, { message: 'dateTo must be a valid YYYY-MM-DD date' }),
    groupBy: z.enum(['day', 'week', 'month']).default('day'),
  })
  .refine((data) => data.dateFrom <= data.dateTo, {
    message: 'dateFrom must be less than or equal to dateTo',
    path: ['dateFrom'],
  });
