import { Router } from 'express';
import { z } from 'zod';
import { APP_NAME, APP_VERSION } from '@toms/shared';
import { connectDatabase, getDatabaseStatus } from '../config/database';
import { AppError } from '../middleware/errorHandler';

const connectDbSchema = z.object({
  uri: z.string().trim().min(10, 'MongoDB URI is required'),
});

export function createSystemRouter(): Router {
  const router = Router();

  router.get('/info', (_req, res) => {
    res.json({
      appName: APP_NAME,
      version: APP_VERSION,
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      database: getDatabaseStatus(),
    });
  });

  router.post('/database/connect', async (req, res, next) => {
    try {
      const parsed = connectDbSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid MongoDB URI', 400, 'VALIDATION_ERROR');
      }

      const connected = await connectDatabase(parsed.data.uri);
      const status = getDatabaseStatus();
      if (!connected) {
        throw new AppError(status.message, 502, 'DATABASE_CONNECTION_FAILED');
      }

      res.json({ ok: true, database: status });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
