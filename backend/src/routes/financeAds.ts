import { Router } from 'express';
import {
  createAdCampaignSqlite,
  getAdCampaignByIdSqlite,
  getAdSpendRuleRowSqlite,
  getOrCreateAdSpendRuleSqlite,
  listAdCampaignsSqlite,
  serializeAdCampaignBudgetRow,
  serializeAdSpendRuleRow,
  updateAdCampaignSqlite,
  upsertAdSpendRuleSqlite,
} from '../db/repositories/financeRepo';
import { isValidUuid } from '../db/repositories/ordersRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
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
  router.use(requireSqlite);

  router.get('/rule', (_req, res, next) => {
    try {
      res.json(getOrCreateAdSpendRuleSqlite());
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
      const existing = getAdSpendRuleRowSqlite();

      let nextLastGeneratedDate: string | null = existing?.lastGeneratedDate ?? null;

      if (!existing) {
        nextLastGeneratedDate = null;
      } else if (!existing.isActive && parsed.data.isActive) {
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

      const updated = upsertAdSpendRuleSqlite({
        dailyAmountCents: parsed.data.dailyAmountCents,
        startDate: parsed.data.startDate,
        isActive: parsed.data.isActive,
        note: parsed.data.note ?? '',
        lastGeneratedDate: nextLastGeneratedDate,
      });

      let createdCount = 0;
      if (updated.isActive && updated.dailyAmountCents > 0) {
        const result = await runAdSpendCatchUp();
        createdCount = result.createdCount;
      }

      const refreshed = getAdSpendRuleRowSqlite();
      res.json({
        ...(refreshed ? serializeAdSpendRuleRow(refreshed) : updated),
        createdCount,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/campaigns', (_req, res, next) => {
    try {
      res.json(listAdCampaignsSqlite());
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

      const created = createAdCampaignSqlite({
        campaignName: parsed.data.campaignName,
        totalBudgetCents: parsed.data.totalBudgetCents,
        days: parsed.data.days,
        startDate: parsed.data.startDate,
        isActive: parsed.data.isActive,
        note: parsed.data.note ?? '',
      });

      let createdCount = 0;
      if (created.isActive) {
        const result = await runAdSpendCatchUp();
        createdCount = result.createdCount;
      }

      const refreshed = getAdCampaignByIdSqlite(created.id);
      res.status(201).json({
        ...(refreshed ? serializeAdCampaignBudgetRow(refreshed) : created),
        createdCount,
      });
    } catch (err) {
      next(err);
    }
  });

  router.put('/campaigns/:id', async (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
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

      const existing = getAdCampaignByIdSqlite(req.params.id);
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

      const updated = updateAdCampaignSqlite(req.params.id, {
        campaignName: parsed.data.campaignName,
        totalBudgetCents: parsed.data.totalBudgetCents,
        days: parsed.data.days,
        startDate: parsed.data.startDate,
        isActive: parsed.data.isActive,
        note: parsed.data.note ?? '',
        lastGeneratedDate: nextLastGeneratedDate,
      });

      if (!updated) {
        throw new AppError('Ad campaign not found.', 404, 'CAMPAIGN_NOT_FOUND');
      }

      let createdCount = 0;
      if (updated.isActive) {
        const result = await runAdSpendCatchUp();
        createdCount = result.createdCount;
      }

      const refreshed = getAdCampaignByIdSqlite(updated.id);
      res.json({
        ...(refreshed ? serializeAdCampaignBudgetRow(refreshed) : updated),
        createdCount,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
