import { and, between, eq, isNotNull, sql } from 'drizzle-orm';
import {
  FinanceReportSummary,
  ReportCategoryTotal,
  ReportGroupBy,
  ReportTimeSeriesBucket,
} from '@privateprofit/shared';
import { getDb } from '../db/client';
import { financeEntries, orders, products, stockPurchases } from '../db/schema';

function parseDateUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDaysUTC(dateStr: string, days: number): string {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTC(dt);
}

function getMondayOfWeek(dateStr: string): string {
  const dt = parseDateUTC(dateStr);
  const day = dt.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return formatDateUTC(dt);
}

function addMonthsUTC(monthStr: string, months: number): string {
  const [y, m] = monthStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, 1));
  return dt.toISOString().slice(0, 7);
}

function getBucketKey(dateStr: string, groupBy: ReportGroupBy): string {
  if (groupBy === 'day') return dateStr;
  if (groupBy === 'week') return getMondayOfWeek(dateStr);
  return dateStr.slice(0, 7);
}

function buildBucketKeys(dateFrom: string, dateTo: string, groupBy: ReportGroupBy): string[] {
  const keys: string[] = [];
  if (groupBy === 'day') {
    let cursor = dateFrom;
    while (cursor <= dateTo) {
      keys.push(cursor);
      cursor = addDaysUTC(cursor, 1);
    }
    return keys;
  }

  if (groupBy === 'week') {
    let cursor = getMondayOfWeek(dateFrom);
    const endMonday = getMondayOfWeek(dateTo);
    while (cursor <= endMonday) {
      keys.push(cursor);
      cursor = addDaysUTC(cursor, 7);
    }
    return keys;
  }

  let cursor = dateFrom.slice(0, 7);
  const endMonth = dateTo.slice(0, 7);
  while (cursor <= endMonth) {
    keys.push(cursor);
    cursor = addMonthsUTC(cursor, 1);
  }
  return keys;
}

function formatBucketLabel(key: string, groupBy: ReportGroupBy): string {
  if (groupBy === 'week') {
    const sunday = addDaysUTC(key, 6);
    return `${key} to ${sunday}`;
  }
  return key;
}

export function getFinanceReportSummary(params: {
  dateFrom: string;
  dateTo: string;
  groupBy: ReportGroupBy;
}): FinanceReportSummary {
  const { dateFrom, dateTo, groupBy } = params;
  const db = getDb();

  const signedAmountExpr = sql<number>`COALESCE(SUM(CASE WHEN ${financeEntries.isReversal} = 1 THEN -${financeEntries.amountCents} ELSE ${financeEntries.amountCents} END), 0)`;

  const byCategoryRows = db
    .select({
      type: financeEntries.type,
      category: financeEntries.category,
      amountCents: signedAmountExpr,
    })
    .from(financeEntries)
    .where(between(financeEntries.date, dateFrom, dateTo))
    .groupBy(financeEntries.type, financeEntries.category)
    .all();

  const byDateRows = db
    .select({
      date: financeEntries.date,
      type: financeEntries.type,
      amountCents: signedAmountExpr,
    })
    .from(financeEntries)
    .where(between(financeEntries.date, dateFrom, dateTo))
    .groupBy(financeEntries.date, financeEntries.type)
    .all();

  const dispatchedRow = db
    .select({ count: sql<number>`count(*)` })
    .from(orders)
    .where(
      and(
        isNotNull(orders.dispatchedAt),
        sql`date(datetime(${orders.dispatchedAt}, '+330 minutes')) BETWEEN ${dateFrom} AND ${dateTo}`,
      ),
    )
    .get();

  const returnedCountRows = db
    .select({
      returnCondition: orders.returnCondition,
      count: sql<number>`count(*)`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.status, 'RETURNED'),
        isNotNull(orders.returnedAt),
        sql`date(datetime(${orders.returnedAt}, '+330 minutes')) BETWEEN ${dateFrom} AND ${dateTo}`,
      ),
    )
    .groupBy(orders.returnCondition)
    .all();

  const damagedCostRow = db
    .select({
      totalCents: sql<number>`COALESCE(SUM(${financeEntries.amountCents}), 0)`,
    })
    .from(orders)
    .innerJoin(financeEntries, eq(financeEntries.orderId, orders.id))
    .where(
      and(
        eq(orders.status, 'RETURNED'),
        eq(orders.returnCondition, 'DAMAGED'),
        isNotNull(orders.returnedAt),
        sql`date(datetime(${orders.returnedAt}, '+330 minutes')) BETWEEN ${dateFrom} AND ${dateTo}`,
        eq(financeEntries.source, 'ORDER_DISPATCH'),
        eq(financeEntries.type, 'EXPENSE'),
        eq(financeEntries.category, 'Product Cost'),
      ),
    )
    .get();

  const purchaseRow = db
    .select({
      totalCents: sql<number>`COALESCE(SUM(${stockPurchases.totalCostCents}), 0)`,
      unpaidTotalCents: sql<number>`COALESCE(SUM(CASE WHEN ${stockPurchases.paymentStatus} = 'UNPAID' THEN ${stockPurchases.totalCostCents} ELSE 0 END), 0)`,
    })
    .from(stockPurchases)
    .where(
      sql`date(datetime(${stockPurchases.purchaseDate}, '+330 minutes')) BETWEEN ${dateFrom} AND ${dateTo}`,
    )
    .get();

  const stockValueRow = db
    .select({
      totalCents: sql<number>`COALESCE(SUM(${products.stockQuantity} * ${products.costPriceCents}), 0)`,
    })
    .from(products)
    .get();

  const incomeByCategory: ReportCategoryTotal[] = [];
  const expensesByCategory: ReportCategoryTotal[] = [];
  let incomeCents = 0;
  let expensesCents = 0;
  let adsTotalCents = 0;
  let packagingTotalCents = 0;
  let productCostTotalCents = 0;
  let returnCourierCents = 0;

  for (const row of byCategoryRows) {
    const amount = Math.round(row.amountCents);
    if (row.type === 'INCOME') {
      incomeCents += amount;
      incomeByCategory.push({ category: row.category, amountCents: amount });
    } else {
      expensesCents += amount;
      expensesByCategory.push({ category: row.category, amountCents: amount });
      if (row.category === 'Ads') adsTotalCents = amount;
      if (row.category === 'Packaging') packagingTotalCents = amount;
      if (row.category === 'Product Cost') productCostTotalCents = amount;
      if (row.category === 'Return Courier') returnCourierCents = amount;
    }
  }

  incomeByCategory.sort(
    (a, b) => b.amountCents - a.amountCents || a.category.localeCompare(b.category),
  );
  expensesByCategory.sort(
    (a, b) => b.amountCents - a.amountCents || a.category.localeCompare(b.category),
  );

  const bucketTotals = new Map<string, { incomeCents: number; expensesCents: number }>();
  for (const key of buildBucketKeys(dateFrom, dateTo, groupBy)) {
    bucketTotals.set(key, { incomeCents: 0, expensesCents: 0 });
  }

  for (const row of byDateRows) {
    const key = getBucketKey(row.date, groupBy);
    const bucket = bucketTotals.get(key);
    if (!bucket) continue;
    const amount = Math.round(row.amountCents);
    if (row.type === 'INCOME') {
      bucket.incomeCents += amount;
    } else {
      bucket.expensesCents += amount;
    }
  }

  const timeSeries: ReportTimeSeriesBucket[] = Array.from(bucketTotals.entries()).map(
    ([period, vals]) => ({
      period,
      label: formatBucketLabel(period, groupBy),
      incomeCents: vals.incomeCents,
      expensesCents: vals.expensesCents,
      profitCents: vals.incomeCents - vals.expensesCents,
    }),
  );

  const dispatchedOrders = dispatchedRow?.count ?? 0;
  let returnedResellableOrders = 0;
  let returnedDamagedOrders = 0;
  for (const row of returnedCountRows) {
    if (row.returnCondition === 'RESELLABLE') returnedResellableOrders = row.count;
    if (row.returnCondition === 'DAMAGED') returnedDamagedOrders = row.count;
  }
  const returnedOrders = returnedResellableOrders + returnedDamagedOrders;
  const damagedProductCostCents = Math.round(damagedCostRow?.totalCents ?? 0);

  return {
    dateFrom,
    dateTo,
    groupBy,
    totals: {
      incomeCents,
      expensesCents,
      profitCents: incomeCents - expensesCents,
    },
    incomeByCategory,
    expensesByCategory,
    counts: {
      dispatchedOrders,
      returnedOrders,
      returnedResellableOrders,
      returnedDamagedOrders,
    },
    returnLoss: {
      damagedProductCostCents,
      returnCourierCents,
      totalCents: damagedProductCostCents + returnCourierCents,
    },
    highlights: {
      adsTotalCents,
      packagingTotalCents,
      productCostTotalCents,
    },
    stockPurchases: {
      totalCents: Math.round(purchaseRow?.totalCents ?? 0),
      unpaidTotalCents: Math.round(purchaseRow?.unpaidTotalCents ?? 0),
    },
    currentStockValueCents: Math.round(stockValueRow?.totalCents ?? 0),
    timeSeries,
  };
}
