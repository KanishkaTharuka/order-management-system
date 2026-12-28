import { Router } from 'express';
import { z } from 'zod';
import {
  listEligibleOrdersForExportSqlite,
  listExportHistorySqlite,
} from '../db/repositories/exportsRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import {
  confirmExportBatchProcessed,
  generateConfirmedExport,
} from '../services/exportService';

const generateExportSchema = z.object({
  orderIds: z.array(z.string()).optional(),
  includePreviouslyExported: z.boolean().optional().default(false),
  format: z.enum(['STANDARD_PRIVATEPROFIT', 'COURIER_UPLOAD']).default('STANDARD_PRIVATEPROFIT'),
  targetPath: z.string().trim().optional(),
});

export function createExportsRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/eligible', (req, res, next) => {
    try {
      const includeExported = req.query.includePreviouslyExported === 'true';
      const orders = listEligibleOrdersForExportSqlite({
        includePreviouslyExported: includeExported,
      });
      res.json(orders);
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', (_req, res, next) => {
    try {
      res.json(listExportHistorySqlite(100));
    } catch (err) {
      next(err);
    }
  });

  router.post('/generate', async (req, res, next) => {
    try {
      const parsed = generateExportSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid export request',
          400,
          'VALIDATION_ERROR',
        );
      }

      const result = await generateConfirmedExport(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:batchId/confirm', async (req, res, next) => {
    try {
      const updatedBatch = await confirmExportBatchProcessed(req.params.batchId);
      res.json(updatedBatch);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
