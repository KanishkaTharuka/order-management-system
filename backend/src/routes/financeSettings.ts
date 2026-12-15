import { Router } from 'express';
import {
  getOrCreateFinanceSettingsSqlite,
  upsertFinanceSettingsSqlite,
} from '../db/repositories/financeRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { upsertFinanceSettingsSchema } from '../validators/financeValidators';

export function createFinanceSettingsRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (_req, res, next) => {
    try {
      res.json(getOrCreateFinanceSettingsSqlite());
    } catch (err) {
      next(err);
    }
  });

  router.put('/', (req, res, next) => {
    try {
      const parsed = upsertFinanceSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid finance settings payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const updated = upsertFinanceSettingsSqlite(parsed.data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
