import { Router } from 'express';
import { APP_SHORT_NAME, APP_VERSION, HealthResponse } from '@toms/shared';
import { BackendEnv } from '../config/env';
import { getDatabaseStatus } from '../config/database';

export function createHealthRouter(env: BackendEnv): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const dbStatus = getDatabaseStatus();
    const payload: HealthResponse = {
      status: 'ok',
      service: `${APP_SHORT_NAME} Local API`,
      version: APP_VERSION,
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      database: dbStatus,
    };
    res.json(payload);
  });

  return router;
}
