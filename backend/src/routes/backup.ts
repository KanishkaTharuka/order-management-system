import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { z } from 'zod';
import { BackendEnv } from '../config/env';
import { getSqliteInstance } from '../db/client';
import { listAllExportBatchesForBackupSqlite } from '../db/repositories/exportsRepo';
import { listAllImportBatchesForBackupSqlite } from '../db/repositories/importsRepo';
import { listLocationsSqlite } from '../db/repositories/locationsRepo';
import { listAllOrdersForBackupSqlite } from '../db/repositories/ordersRepo';
import { resolveProfileDataDir } from '../db/repositories/profileRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { inspectRestoreBackup, restoreFromBackup } from '../services/backupRestoreService';

const sqliteBackupSchema = z.object({
  destinationPath: z.string().trim().min(1, 'Backup destination path is required'),
});

const sqliteRestoreSchema = z.object({
  filePath: z.string().trim().min(1, 'Backup file path is required'),
});

export function createBackupRouter(env?: BackendEnv): Router {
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

  router.post('/sqlite', async (req, res, next) => {
    try {
      const parsed = sqliteBackupSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid backup destination path',
          400,
          'VALIDATION_ERROR',
        );
      }
      const destinationPath = path.resolve(parsed.data.destinationPath);
      fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
      await getSqliteInstance().backup(destinationPath);
      res.json({ ok: true, filePath: destinationPath });
    } catch (err) {
      next(err);
    }
  });

  router.post('/restore/inspect', (req, res, next) => {
    try {
      const parsed = sqliteRestoreSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid backup file path',
          400,
          'VALIDATION_ERROR',
        );
      }
      const info = inspectRestoreBackup(parsed.data.filePath);
      res.json(info);
    } catch (err) {
      next(err);
    }
  });

  router.post('/restore', async (req, res, next) => {
    try {
      if (!env) {
        throw new AppError('Backend environment is not configured for restore.', 500, 'SERVER_ERROR');
      }
      const parsed = sqliteRestoreSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid backup file path',
          400,
          'VALIDATION_ERROR',
        );
      }
      const result = await restoreFromBackup(
        parsed.data.filePath,
        env.PRIVATEPROFIT_DB_PATH,
        resolveProfileDataDir(env),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
