import { Router } from 'express';
import { getDashboardOrderStatsSqlite } from '../db/repositories/ordersRepo';
import { requireSqlite } from '../middleware/requireDatabase';

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/stats', (_req, res, next) => {
    try {
      res.json(getDashboardOrderStatsSqlite());
    } catch (err) {
      next(err);
    }
  });

  return router;
}
