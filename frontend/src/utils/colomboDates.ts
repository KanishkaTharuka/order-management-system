export function getColomboTodayDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(now);
}

function parseDateUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUTC(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function addDaysToColomboDate(dateStr: string, days: number): string {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTC(dt);
}

export type ReportDatePreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_7_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export function getColomboPresetRange(
  preset: Exclude<ReportDatePreset, 'custom'>,
  now = new Date(),
): { dateFrom: string; dateTo: string } {
  const today = getColomboTodayDate(now);

  switch (preset) {
    case 'today':
      return { dateFrom: today, dateTo: today };
    case 'yesterday': {
      const yesterday = addDaysToColomboDate(today, -1);
      return { dateFrom: yesterday, dateTo: yesterday };
    }
    case 'this_week': {
      const dt = parseDateUTC(today);
      const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ...
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = addDaysToColomboDate(today, diffToMonday);
      return { dateFrom: monday, dateTo: today };
    }
    case 'last_7_days': {
      return { dateFrom: addDaysToColomboDate(today, -6), dateTo: today };
    }
    case 'this_month': {
      return { dateFrom: `${today.slice(0, 7)}-01`, dateTo: today };
    }
    case 'last_month': {
      const [y, m] = today.split('-').map(Number);
      const firstOfThisMonth = new Date(Date.UTC(y, m - 1, 1));
      const lastOfLastMonth = new Date(firstOfThisMonth.getTime() - 24 * 60 * 60 * 1000);
      const lastDate = formatDateUTC(lastOfLastMonth);
      return { dateFrom: `${lastDate.slice(0, 7)}-01`, dateTo: lastDate };
    }
  }
}
