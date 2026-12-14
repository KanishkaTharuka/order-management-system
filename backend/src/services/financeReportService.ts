import {
  FinanceReportSummary,
  ReportCategoryTotal,
  ReportGroupBy,
  ReportTimeSeriesBucket,
} from '@toms/shared';
import { FinanceEntryModel } from '../models/FinanceEntry';
import { OrderModel } from '../models/Order';
import { ProductModel } from '../models/Product';
import { StockPurchaseModel } from '../models/StockPurchase';

const COLOMBO_TZ = 'Asia/Colombo';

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

export async function getFinanceReportSummary(params: {
  dateFrom: string;
  dateTo: string;
  groupBy: ReportGroupBy;
}): Promise<FinanceReportSummary> {
  const { dateFrom, dateTo, groupBy } = params;

  const [entryFacets, dispatchedAgg, returnedAgg, purchaseAgg, stockValueAgg] = await Promise.all([
    FinanceEntryModel.aggregate<{
      byCategory: { _id: { type: 'INCOME' | 'EXPENSE'; category: string }; amountCents: number }[];
      byDate: { _id: { date: string; type: 'INCOME' | 'EXPENSE' }; amountCents: number }[];
    }>([
      { $match: { date: { $gte: dateFrom, $lte: dateTo } } },
      {
        $project: {
          type: 1,
          category: 1,
          date: 1,
          signedAmountCents: {
            $cond: [
              { $eq: ['$isReversal', true] },
              { $multiply: ['$amountCents', -1] },
              '$amountCents',
            ],
          },
        },
      },
      {
        $facet: {
          byCategory: [
            {
              $group: {
                _id: { type: '$type', category: '$category' },
                amountCents: { $sum: '$signedAmountCents' },
              },
            },
          ],
          byDate: [
            {
              $group: {
                _id: { date: '$date', type: '$type' },
                amountCents: { $sum: '$signedAmountCents' },
              },
            },
          ],
        },
      },
    ]),
    OrderModel.aggregate<{ count: number }>([
      { $match: { dispatchedAt: { $ne: null } } },
      {
        $project: {
          localDate: {
            $dateToString: { date: '$dispatchedAt', format: '%Y-%m-%d', timezone: COLOMBO_TZ },
          },
        },
      },
      { $match: { localDate: { $gte: dateFrom, $lte: dateTo } } },
      { $count: 'count' },
    ]),
    OrderModel.aggregate<{
      counts: { _id: string | null; count: number }[];
      damagedProductCost: { totalCents: number }[];
    }>([
      { $match: { status: 'RETURNED', returnedAt: { $ne: null } } },
      {
        $project: {
          returnCondition: 1,
          localDate: {
            $dateToString: { date: '$returnedAt', format: '%Y-%m-%d', timezone: COLOMBO_TZ },
          },
        },
      },
      { $match: { localDate: { $gte: dateFrom, $lte: dateTo } } },
      {
        $facet: {
          counts: [{ $group: { _id: '$returnCondition', count: { $sum: 1 } } }],
          damagedProductCost: [
            { $match: { returnCondition: 'DAMAGED' } },
            {
              $lookup: {
                from: 'finance_entries',
                let: { oid: '$_id' },
                pipeline: [
                  {
                    $match: {
                      $expr: {
                        $and: [
                          { $eq: ['$orderId', '$$oid'] },
                          { $eq: ['$source', 'ORDER_DISPATCH'] },
                          { $eq: ['$type', 'EXPENSE'] },
                          { $eq: ['$category', 'Product Cost'] },
                        ],
                      },
                    },
                  },
                  { $project: { amountCents: 1 } },
                ],
                as: 'costEntries',
              },
            },
            { $unwind: '$costEntries' },
            { $group: { _id: null, totalCents: { $sum: '$costEntries.amountCents' } } },
          ],
        },
      },
    ]),
    StockPurchaseModel.aggregate<{ totalCents: number; unpaidTotalCents: number }>([
      {
        $project: {
          totalCostCents: 1,
          paymentStatus: 1,
          localDate: {
            $dateToString: { date: '$purchaseDate', format: '%Y-%m-%d', timezone: COLOMBO_TZ },
          },
        },
      },
      { $match: { localDate: { $gte: dateFrom, $lte: dateTo } } },
      {
        $group: {
          _id: null,
          totalCents: { $sum: '$totalCostCents' },
          unpaidTotalCents: {
            $sum: {
              $cond: [{ $eq: ['$paymentStatus', 'UNPAID'] }, '$totalCostCents', 0],
            },
          },
        },
      },
    ]),
    ProductModel.aggregate<{ totalCents: number }>([
      {
        $group: {
          _id: null,
          totalCents: { $sum: { $multiply: ['$stockQuantity', '$costPriceCents'] } },
        },
      },
    ]),
  ]);

  const byCategoryRows = entryFacets[0]?.byCategory ?? [];
  const byDateRows = entryFacets[0]?.byDate ?? [];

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
    if (row._id.type === 'INCOME') {
      incomeCents += amount;
      incomeByCategory.push({ category: row._id.category, amountCents: amount });
    } else {
      expensesCents += amount;
      expensesByCategory.push({ category: row._id.category, amountCents: amount });
      if (row._id.category === 'Ads') adsTotalCents = amount;
      if (row._id.category === 'Packaging') packagingTotalCents = amount;
      if (row._id.category === 'Product Cost') productCostTotalCents = amount;
      if (row._id.category === 'Return Courier') returnCourierCents = amount;
    }
  }

  incomeByCategory.sort((a, b) => b.amountCents - a.amountCents || a.category.localeCompare(b.category));
  expensesByCategory.sort((a, b) => b.amountCents - a.amountCents || a.category.localeCompare(b.category));

  const bucketTotals = new Map<string, { incomeCents: number; expensesCents: number }>();
  for (const key of buildBucketKeys(dateFrom, dateTo, groupBy)) {
    bucketTotals.set(key, { incomeCents: 0, expensesCents: 0 });
  }

  for (const row of byDateRows) {
    const key = getBucketKey(row._id.date, groupBy);
    const bucket = bucketTotals.get(key);
    if (!bucket) continue;
    const amount = Math.round(row.amountCents);
    if (row._id.type === 'INCOME') {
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

  const dispatchedOrders = dispatchedAgg[0]?.count ?? 0;
  const returnedCountRows = returnedAgg[0]?.counts ?? [];
  let returnedResellableOrders = 0;
  let returnedDamagedOrders = 0;
  for (const row of returnedCountRows) {
    if (row._id === 'RESELLABLE') returnedResellableOrders = row.count;
    if (row._id === 'DAMAGED') returnedDamagedOrders = row.count;
  }
  const returnedOrders = returnedResellableOrders + returnedDamagedOrders;
  const damagedProductCostCents = Math.round(
    returnedAgg[0]?.damagedProductCost[0]?.totalCents ?? 0,
  );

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
      totalCents: Math.round(purchaseAgg[0]?.totalCents ?? 0),
      unpaidTotalCents: Math.round(purchaseAgg[0]?.unpaidTotalCents ?? 0),
    },
    currentStockValueCents: Math.round(stockValueAgg[0]?.totalCents ?? 0),
    timeSeries,
  };
}
