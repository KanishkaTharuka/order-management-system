import { Router } from 'express';
import { APP_SHORT_NAME, APP_VERSION, HealthResponse } from '@privateprofit/shared';
import { BackendEnv } from '../config/env';
import { isSqliteInitialized } from '../db/client';

export function createHealthRouter(env: BackendEnv): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const connected = isSqliteInitialized();
    const payload: HealthResponse = {
      status: 'ok',
      service: `${APP_SHORT_NAME} Local API`,
      version: APP_VERSION,
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      database: {
        configured: connected,
        connected,
        message: connected
          ? 'Connected to local SQLite database.'
          : 'SQLite database is not initialized.',
      },
    };
    res.json(payload);
  });

  return router;
}
