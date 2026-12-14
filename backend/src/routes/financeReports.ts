import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { getFinanceReportSummary } from '../services/financeReportService';
import { financeReportQuerySchema } from '../validators/financeValidators';

export function createFinanceReportsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/summary', async (req, res, next) => {
    try {
      const parsed = financeReportQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid report query parameters.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const summary = await getFinanceReportSummary(parsed.data);
      res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
