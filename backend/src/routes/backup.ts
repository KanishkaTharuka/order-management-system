import { Router } from 'express';
import { listAllExportBatchesForBackupSqlite } from '../db/repositories/exportsRepo';
import { listAllImportBatchesForBackupSqlite } from '../db/repositories/importsRepo';
import { listLocationsSqlite } from '../db/repositories/locationsRepo';
import { listAllOrdersForBackupSqlite } from '../db/repositories/ordersRepo';
import { requireSqlite } from '../middleware/requireDatabase';

export function createBackupRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/export', (_req, res, next) => {
    try {
      res.json({
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        orders: listAllOrdersForBackupSqlite(),
        locations: listLocationsSqlite(),
        importBatches: listAllImportBatchesForBackupSqlite(),
        exportBatches: listAllExportBatchesForBackupSqlite(),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
