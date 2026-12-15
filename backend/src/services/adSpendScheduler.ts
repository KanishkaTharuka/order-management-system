import { isDatabaseConnected } from '../config/database';
import { AdCampaignBudgetModel } from '../models/AdCampaignBudget';
import { AdSpendRuleModel } from '../models/AdSpendRule';
import { ensureAdAutoIndexMigration, FinanceEntryModel } from '../models/FinanceEntry';

const THIRTY_MINUTES_MS = 30 * 60 * 1000;

export function getTodayColomboDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(now);
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  return new Date(utc).toISOString().slice(0, 10);
}

export function enumerateDatesInclusive(fromDateStr: string, toDateStr: string): string[] {
  const dates: string[] = [];
  let cursor = fromDateStr;
  while (cursor <= toDateStr) {
    dates.push(cursor);
    cursor = addDaysToDateString(cursor, 1);
  }
  return dates;
}

let activeCatchUpPromise: Promise<{ createdCount: number; lastGeneratedDate: string | null }> | null =
  null;

async function executeCatchUp(
  now = new Date(),
): Promise<{ createdCount: number; lastGeneratedDate: string | null }> {
  if (!isDatabaseConnected()) {
    return { createdCount: 0, lastGeneratedDate: null };
  }

  await ensureAdAutoIndexMigration();

  const today = getTodayColomboDate(now);
  let createdCount = 0;
  let ruleLastGeneratedDate: string | null = null;

  // 1. Daily recurring rule (campaignId: null)
  const rule = await AdSpendRuleModel.findOne({ key: 'DEFAULT' });
  ruleLastGeneratedDate = rule?.lastGeneratedDate ?? null;

  if (rule && rule.isActive && rule.dailyAmountCents > 0) {
    const fromDate = rule.lastGeneratedDate
      ? addDaysToDateString(rule.lastGeneratedDate, 1)
      : rule.startDate;

    if (fromDate <= today) {
      const datesToGenerate = enumerateDatesInclusive(fromDate, today);
      for (const dateStr of datesToGenerate) {
        try {
          await FinanceEntryModel.create({
            type: 'EXPENSE',
            date: dateStr,
            amountCents: rule.dailyAmountCents,
            category: 'Ads',
            note: rule.note ?? '',
            source: 'AD_AUTO',
            campaignId: null,
            campaignName: '',
          });
          createdCount += 1;
        } catch (err) {
          const mongoErr = err as { code?: number };
          if (mongoErr?.code !== 11000) {
            throw err;
          }
          // Duplicate (source='AD_AUTO', date, campaignId=null) safely ignored
        }
      }

      await AdSpendRuleModel.updateOne(
        { _id: rule._id },
        { $set: { lastGeneratedDate: today } },
      );
      ruleLastGeneratedDate = today;
    }
  }

  // 2. Campaign budgets (unique per campaignId + date)
  const campaigns = await AdCampaignBudgetModel.find({ isActive: true });
  for (const campaign of campaigns) {
    if (campaign.totalBudgetCents <= 0 || campaign.days < 1) continue;

    const endDate = addDaysToDateString(campaign.startDate, campaign.days - 1);
    const fromDate = campaign.lastGeneratedDate
      ? addDaysToDateString(campaign.lastGeneratedDate, 1)
      : campaign.startDate;
    const effectiveEnd = today < endDate ? today : endDate;

    if (fromDate > effectiveEnd) {
      if (campaign.lastGeneratedDate && campaign.lastGeneratedDate >= endDate) {
        await AdCampaignBudgetModel.updateOne(
          { _id: campaign._id },
          { $set: { isActive: false } },
        );
      }
      continue;
    }

    const baseDailyCents = Math.floor(campaign.totalBudgetCents / campaign.days);
    const remainderCents = campaign.totalBudgetCents % campaign.days;
    const noteText = campaign.note?.trim()
      ? `${campaign.campaignName} - ${campaign.note.trim()}`
      : campaign.campaignName;

    const datesToGenerate = enumerateDatesInclusive(fromDate, effectiveEnd);
    for (const dateStr of datesToGenerate) {
      const amountCents =
        dateStr === endDate ? baseDailyCents + remainderCents : baseDailyCents;
      if (amountCents <= 0) continue;

      try {
        await FinanceEntryModel.create({
          type: 'EXPENSE',
          date: dateStr,
          amountCents,
          category: 'Ads',
          note: noteText,
          source: 'AD_AUTO',
          campaignId: campaign._id,
          campaignName: campaign.campaignName,
        });
        createdCount += 1;
      } catch (err) {
        const mongoErr = err as { code?: number };
        if (mongoErr?.code !== 11000) {
          throw err;
        }
        // Duplicate (source='AD_AUTO', date, campaignId) safely ignored
      }
    }

    const completed = effectiveEnd >= endDate;
    await AdCampaignBudgetModel.updateOne(
      { _id: campaign._id },
      {
        $set: {
          lastGeneratedDate: effectiveEnd,
          ...(completed ? { isActive: false } : {}),
        },
      },
    );
  }

  return { createdCount, lastGeneratedDate: ruleLastGeneratedDate };
}

export function runAdSpendCatchUp(
  now = new Date(),
): Promise<{ createdCount: number; lastGeneratedDate: string | null }> {
  if (activeCatchUpPromise) {
    return activeCatchUpPromise;
  }
  activeCatchUpPromise = executeCatchUp(now).finally(() => {
    activeCatchUpPromise = null;
  });
  return activeCatchUpPromise;
}

export function startAdSpendScheduler(): () => void {
  void runAdSpendCatchUp().catch((err) => {
    console.error('[TOMS Finance] Ad spend catch-up error:', err);
  });

  const timer = setInterval(() => {
    void runAdSpendCatchUp().catch((err) => {
      console.error('[TOMS Finance] Ad spend interval error:', err);
    });
  }, THIRTY_MINUTES_MS);

  return () => {
    clearInterval(timer);
  };
}
