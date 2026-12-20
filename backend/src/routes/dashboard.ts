import { Router } from 'express';
import { z } from 'zod';
import { getDashboardOrderStatsSqlite } from '../db/repositories/ordersRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { getColomboTodayDate, getDashboardOverview } from '../services/dashboardService';

const dateStringRegex = /^\d{4}-\d{2}-\d{2}$/;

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

const overviewQuerySchema = z
  .object({
    from: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || isValidCalendarDate(val), {
        message: 'from must be a valid YYYY-MM-DD date',
      }),
    to: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || isValidCalendarDate(val), {
        message: 'to must be a valid YYYY-MM-DD date',
      }),
  })
  .refine(
    (data) => {
      if (data.from && data.to) return data.from <= data.to;
      return true;
    },
    { message: 'from must be less than or equal to to', path: ['from'] },
  );

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/stats', (_req, res, next) => {
    try {
      res.json(getDashboardOrderStatsSqlite());
    } catch (err) {
      next(err);
    }
  });

  router.get('/overview', (req, res, next) => {
    try {
      const parsed = overviewQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid dashboard query parameters.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const today = getColomboTodayDate();
      const from = parsed.data.from || `${today.slice(0, 7)}-01`;
      const to = parsed.data.to || today;
      if (from > to) {
        throw new AppError('from must be less than or equal to to', 400, 'VALIDATION_ERROR');
      }

      res.json(getDashboardOverview({ from, to }));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
