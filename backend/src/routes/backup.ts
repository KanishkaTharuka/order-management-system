import { Router } from 'express';
import { requireDatabase } from '../middleware/requireDatabase';
import { ExportBatchModel } from '../models/ExportBatch';
import { ImportBatchModel } from '../models/ImportBatch';
import { LocationModel, serializeLocation } from '../models/Location';
import { OrderModel, serializeOrder } from '../models/Order';

export function createBackupRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/export', async (_req, res, next) => {
    try {
      const [orders, locations, importBatches, exportBatches] = await Promise.all([
        OrderModel.find().sort({ importedDate: -1 }),
        LocationModel.find().sort({ province: 1, district: 1, city: 1 }),
        ImportBatchModel.find().sort({ importedAt: -1 }).lean(),
        ExportBatchModel.find().sort({ exportedAt: -1 }).lean(),
      ]);

      res.json({
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        orders: orders.map(serializeOrder),
        locations: locations.map(serializeLocation),
        importBatches,
        exportBatches,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
