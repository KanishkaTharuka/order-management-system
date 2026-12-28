import { Router } from 'express';
import { APP_NAME, APP_VERSION } from '@privateprofit/shared';
import { isSqliteInitialized } from '../db/client';

export function createSystemRouter(): Router {
  const router = Router();

  router.get('/info', (_req, res) => {
    const connected = isSqliteInitialized();
    res.json({
      appName: APP_NAME,
      version: APP_VERSION,
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      database: {
        configured: connected,
        connected,
        message: connected
          ? 'Connected to local SQLite database.'
          : 'SQLite database is not initialized.',
      },
    });
  });

  return router;
}
