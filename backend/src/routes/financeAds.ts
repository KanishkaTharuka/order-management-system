import { Router } from 'express';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { AdSpendRuleModel, serializeAdSpendRule } from '../models/AdSpendRule';
import {
  addDaysToDateString,
  getTodayColomboDate,
  runAdSpendCatchUp,
} from '../services/adSpendScheduler';
import { upsertAdSpendRuleSchema } from '../validators/financeValidators';

export function createFinanceAdsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/rule', async (_req, res, next) => {
    try {
      let rule = await AdSpendRuleModel.findOne({ key: 'DEFAULT' });
      if (!rule) {
        rule = await AdSpendRuleModel.create({
          key: 'DEFAULT',
          dailyAmountCents: 0,
          startDate: getTodayColomboDate(),
          isActive: false,
          lastGeneratedDate: null,
          note: '',
        });
      }
      res.json(serializeAdSpendRule(rule));
    } catch (err) {
      next(err);
    }
  });

  router.put('/rule', async (req, res, next) => {
    try {
      const parsed = upsertAdSpendRuleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid ad spend rule payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const today = getTodayColomboDate();
      const existing = await AdSpendRuleModel.findOne({ key: 'DEFAULT' });

      let nextLastGeneratedDate: string | null = existing?.lastGeneratedDate ?? null;

      if (!existing) {
        nextLastGeneratedDate = null;
      } else if (!existing.isActive && parsed.data.isActive) {
        // Resuming from pause: if startDate wasn't moved to a past date, start from today (no backfill of paused days)
        if (parsed.data.startDate === existing.startDate && existing.lastGeneratedDate !== null) {
          nextLastGeneratedDate = addDaysToDateString(today, -1);
        } else if (parsed.data.startDate < (existing.lastGeneratedDate ?? today)) {
          nextLastGeneratedDate = null;
        }
      } else if (
        parsed.data.startDate < (existing.lastGeneratedDate ?? '') ||
        (existing.lastGeneratedDate === null && parsed.data.startDate !== existing.startDate)
      ) {
        nextLastGeneratedDate = null;
      }

      const updated = await AdSpendRuleModel.findOneAndUpdate(
        { key: 'DEFAULT' },
        {
          $set: {
            dailyAmountCents: parsed.data.dailyAmountCents,
            startDate: parsed.data.startDate,
            isActive: parsed.data.isActive,
            note: parsed.data.note ?? '',
            lastGeneratedDate: nextLastGeneratedDate,
          },
        },
        { upsert: true, new: true, runValidators: true },
      );

      let createdCount = 0;
      if (updated.isActive && updated.dailyAmountCents > 0) {
        const result = await runAdSpendCatchUp();
        createdCount = result.createdCount;
      }

      const refreshed = await AdSpendRuleModel.findById(updated._id);
      res.json({
        ...serializeAdSpendRule(refreshed ?? updated),
        createdCount,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
