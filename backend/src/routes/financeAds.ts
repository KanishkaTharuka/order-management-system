import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import {
  AdCampaignBudgetModel,
  serializeAdCampaignBudget,
} from '../models/AdCampaignBudget';
import { AdSpendRuleModel, serializeAdSpendRule } from '../models/AdSpendRule';
import {
  addDaysToDateString,
  getTodayColomboDate,
  runAdSpendCatchUp,
} from '../services/adSpendScheduler';
import {
  createAdCampaignSchema,
  updateAdCampaignSchema,
  upsertAdSpendRuleSchema,
} from '../validators/financeValidators';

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

  router.get('/campaigns', async (_req, res, next) => {
    try {
      const campaigns = await AdCampaignBudgetModel.find().sort({ createdAt: -1 });
      res.json(campaigns.map(serializeAdCampaignBudget));
    } catch (err) {
      next(err);
    }
  });

  router.post('/campaigns', async (req, res, next) => {
    try {
      const parsed = createAdCampaignSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid ad campaign payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const created = await AdCampaignBudgetModel.create({
        campaignName: parsed.data.campaignName,
        totalBudgetCents: parsed.data.totalBudgetCents,
        days: parsed.data.days,
        startDate: parsed.data.startDate,
        isActive: parsed.data.isActive,
        lastGeneratedDate: null,
        note: parsed.data.note ?? '',
      });

      let createdCount = 0;
      if (created.isActive) {
        const result = await runAdSpendCatchUp();
        createdCount = result.createdCount;
      }

      const refreshed = await AdCampaignBudgetModel.findById(created._id);
      res.status(201).json({
        ...serializeAdCampaignBudget(refreshed ?? created),
        createdCount,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/campaigns/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid campaign identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateAdCampaignSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid ad campaign update payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = await AdCampaignBudgetModel.findById(req.params.id);
      if (!existing) {
        throw new AppError('Ad campaign not found.', 404, 'CAMPAIGN_NOT_FOUND');
      }

      const today = getTodayColomboDate();
      let nextLastGeneratedDate: string | null = existing.lastGeneratedDate ?? null;

      if (!existing.isActive && parsed.data.isActive) {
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

      const updated = await AdCampaignBudgetModel.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            campaignName: parsed.data.campaignName,
            totalBudgetCents: parsed.data.totalBudgetCents,
            days: parsed.data.days,
            startDate: parsed.data.startDate,
            isActive: parsed.data.isActive,
            note: parsed.data.note ?? '',
            lastGeneratedDate: nextLastGeneratedDate,
          },
        },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new AppError('Ad campaign not found.', 404, 'CAMPAIGN_NOT_FOUND');
      }

      let createdCount = 0;
      if (updated.isActive) {
        const result = await runAdSpendCatchUp();
        createdCount = result.createdCount;
      }

      const refreshed = await AdCampaignBudgetModel.findById(updated._id);
      res.json({
        ...serializeAdCampaignBudget(refreshed ?? updated),
        createdCount,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
