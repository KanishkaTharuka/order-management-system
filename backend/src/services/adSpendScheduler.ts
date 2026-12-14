import { isDatabaseConnected } from '../config/database';
import { AdSpendRuleModel } from '../models/AdSpendRule';
import { FinanceEntryModel } from '../models/FinanceEntry';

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

  const rule = await AdSpendRuleModel.findOne({ key: 'DEFAULT' });
  if (!rule || !rule.isActive || rule.dailyAmountCents <= 0) {
    return { createdCount: 0, lastGeneratedDate: rule?.lastGeneratedDate ?? null };
  }

  const today = getTodayColomboDate(now);
  const fromDate = rule.lastGeneratedDate
    ? addDaysToDateString(rule.lastGeneratedDate, 1)
    : rule.startDate;

  if (fromDate > today) {
    return { createdCount: 0, lastGeneratedDate: rule.lastGeneratedDate };
  }

  const datesToGenerate = enumerateDatesInclusive(fromDate, today);
  let createdCount = 0;

  for (const dateStr of datesToGenerate) {
    try {
      await FinanceEntryModel.create({
        type: 'EXPENSE',
        date: dateStr,
        amountCents: rule.dailyAmountCents,
        category: 'Ads',
        note: rule.note ?? '',
        source: 'AD_AUTO',
      });
      createdCount += 1;
    } catch (err) {
      const mongoErr = err as { code?: number };
      if (mongoErr?.code !== 11000) {
        throw err;
      }
      // Duplicate (source='AD_AUTO', date) safely ignored
    }
  }

  await AdSpendRuleModel.updateOne(
    { _id: rule._id },
    { $set: { lastGeneratedDate: today } },
  );

  return { createdCount, lastGeneratedDate: today };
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
