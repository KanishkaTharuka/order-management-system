import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { FinanceSettingsModel, serializeFinanceSettings } from '../models/FinanceSettings';
import { upsertFinanceSettingsSchema } from '../validators/financeValidators';

export function createFinanceSettingsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (_req, res, next) => {
    try {
      let settings = await FinanceSettingsModel.findOne({ key: 'DEFAULT' });
      if (!settings) {
        settings = await FinanceSettingsModel.create({
          key: 'DEFAULT',
          packagingCostCents: 0,
          shippingFeeCents: 0,
        });
      }
      res.json(serializeFinanceSettings(settings));
    } catch (err) {
      next(err);
    }
  });

  router.put('/', async (req, res, next) => {
    try {
      const parsed = upsertFinanceSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid finance settings payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const updated = await FinanceSettingsModel.findOneAndUpdate(
        { key: 'DEFAULT' },
        {
          $set: {
            packagingCostCents: parsed.data.packagingCostCents,
            shippingFeeCents: parsed.data.shippingFeeCents,
          },
        },
        { upsert: true, new: true, runValidators: true },
      );

      res.json(serializeFinanceSettings(updated));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
