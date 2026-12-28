import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { getDb, isSqliteInitialized } from '../db/client';
import { adCampaignBudgets, adSpendRules, financeEntries } from '../db/schema';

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
  if (!isSqliteInitialized()) {
    return { createdCount: 0, lastGeneratedDate: null };
  }

  const db = getDb();
  const today = getTodayColomboDate(now);

  return db.transaction((tx) => {
    let createdCount = 0;
    let ruleLastGeneratedDate: string | null = null;
    const nowIso = new Date().toISOString();

    // 1. Daily recurring rule (campaignId: null)
    const rule = tx
      .select()
      .from(adSpendRules)
      .where(eq(adSpendRules.key, 'DEFAULT'))
      .get();
    ruleLastGeneratedDate = rule?.lastGeneratedDate ?? null;

    if (rule && rule.isActive && rule.dailyAmountCents > 0) {
      const fromDate = rule.lastGeneratedDate
        ? addDaysToDateString(rule.lastGeneratedDate, 1)
        : rule.startDate;

      if (fromDate <= today) {
        const datesToGenerate = enumerateDatesInclusive(fromDate, today);
        for (const dateStr of datesToGenerate) {
          const result = tx
            .insert(financeEntries)
            .values({
              id: crypto.randomUUID(),
              type: 'EXPENSE',
              date: dateStr,
              amountCents: rule.dailyAmountCents,
              category: 'Ads',
              note: rule.note ?? '',
              source: 'AD_AUTO',
              orderId: null,
              campaignId: null,
              campaignName: '',
              isReversal: false,
              createdAt: nowIso,
              updatedAt: nowIso,
            })
            .onConflictDoNothing()
            .run();
          createdCount += result.changes;
        }

        tx.update(adSpendRules)
          .set({ lastGeneratedDate: today, updatedAt: nowIso })
          .where(eq(adSpendRules.id, rule.id))
          .run();
        ruleLastGeneratedDate = today;
      }
    }

    // 2. Campaign budgets (unique per campaignId + date)
    const campaigns = tx
      .select()
      .from(adCampaignBudgets)
      .where(eq(adCampaignBudgets.isActive, true))
      .all();

    for (const campaign of campaigns) {
      if (campaign.totalBudgetCents <= 0 || campaign.days < 1) continue;

      const endDate = addDaysToDateString(campaign.startDate, campaign.days - 1);
      const fromDate = campaign.lastGeneratedDate
        ? addDaysToDateString(campaign.lastGeneratedDate, 1)
        : campaign.startDate;
      const effectiveEnd = today < endDate ? today : endDate;

      if (fromDate > effectiveEnd) {
        if (campaign.lastGeneratedDate && campaign.lastGeneratedDate >= endDate) {
          tx.update(adCampaignBudgets)
            .set({ isActive: false, updatedAt: nowIso })
            .where(eq(adCampaignBudgets.id, campaign.id))
            .run();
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

        const result = tx
          .insert(financeEntries)
          .values({
            id: crypto.randomUUID(),
            type: 'EXPENSE',
            date: dateStr,
            amountCents,
            category: 'Ads',
            note: noteText,
            source: 'AD_AUTO',
            orderId: null,
            campaignId: campaign.id,
            campaignName: campaign.campaignName,
            isReversal: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .onConflictDoNothing()
          .run();
        createdCount += result.changes;
      }

      const completed = effectiveEnd >= endDate;
      tx.update(adCampaignBudgets)
        .set({
          lastGeneratedDate: effectiveEnd,
          ...(completed ? { isActive: false } : {}),
          updatedAt: nowIso,
        })
        .where(eq(adCampaignBudgets.id, campaign.id))
        .run();
    }

    return { createdCount, lastGeneratedDate: ruleLastGeneratedDate };
  });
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
    console.error('[PrivateProfit Finance] Ad spend catch-up error:', err);
  });

  const timer = setInterval(() => {
    void runAdSpendCatchUp().catch((err) => {
      console.error('[PrivateProfit Finance] Ad spend interval error:', err);
    });
  }, THIRTY_MINUTES_MS);

  return () => {
    clearInterval(timer);
  };
}
