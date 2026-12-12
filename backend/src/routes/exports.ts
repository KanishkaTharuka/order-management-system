import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { ExportBatchModel } from '../models/ExportBatch';
import { OrderModel, serializeOrder } from '../models/Order';
import {
  confirmExportBatchProcessed,
  generateConfirmedExport,
} from '../services/exportService';

const generateExportSchema = z.object({
  orderIds: z.array(z.string()).optional(),
  includePreviouslyExported: z.boolean().optional().default(false),
  format: z.enum(['STANDARD_TOMS', 'COURIER_UPLOAD']).default('STANDARD_TOMS'),
  targetPath: z.string().trim().optional(),
});

export function createExportsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/eligible', async (req, res, next) => {
    try {
      const includeExported = req.query.includePreviouslyExported === 'true';
      const query = includeExported
        ? { status: 'CONFIRMED' }
        : { status: 'CONFIRMED', exportedAt: null };

      const orders = await OrderModel.find(query).sort({ importedDate: -1 });
      res.json(orders.map(serializeOrder));
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', async (_req, res, next) => {
    try {
      const batches = await ExportBatchModel.find().sort({ exportedAt: -1 }).limit(100).lean();
      res.json(
        batches.map((b) => ({
          id: b._id.toString(),
          exportedAt: b.exportedAt.toISOString(),
          fileName: b.fileName,
          orderCount: b.orderCount,
          processingStatus: b.processingStatus,
          confirmedAt: b.confirmedAt ? b.confirmedAt.toISOString() : null,
        })),
      );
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
