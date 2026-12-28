import { and, asc, eq, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import {
  DashboardKpiValue,
  DashboardMarginKpiValue,
  DashboardOverviewResponse,
  DashboardTopProduct,
  RETURN_RATE_ALERT_THRESHOLD_PCT,
  ReportGroupBy,
} from '@privateprofit/shared';
import { getDb } from '../db/client';
import { getOrCreateFinanceSettingsSqlite } from '../db/repositories/financeRepo';
import { financeEntries, orders, products } from '../db/schema';
import { getFinanceReportSummary } from './financeReportService';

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

function addDaysUTC(dateStr: string, days: number): string {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTC(dt);
}

function diffDaysInclusive(from: string, to: string): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((parseDateUTC(to).getTime() - parseDateUTC(from).getTime()) / msPerDay) + 1;
}

function pickGroupBy(dayCount: number): ReportGroupBy {
  if (dayCount <= 31) return 'day';
  if (dayCount <= 120) return 'week';
  return 'month';
}

function calcChangePct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

function makeKpi(value: number, previousValue: number): DashboardKpiValue {
  return {
    value,
    previousValue,
    changePct: calcChangePct(value, previousValue),
  };
}

function calcMarginPct(incomeCents: number, profitCents: number): number | null {
  if (incomeCents === 0) return null;
  return Math.round((profitCents / incomeCents) * 1000) / 10;
}

function makeMarginKpi(
  incomeCents: number,
  profitCents: number,
  prevIncomeCents: number,
  prevProfitCents: number,
): DashboardMarginKpiValue {
  const value = calcMarginPct(incomeCents, profitCents);
  const previousValue = calcMarginPct(prevIncomeCents, prevProfitCents);
  return {
    value,
    previousValue,
    changePct:
      value !== null && previousValue !== null
        ? calcChangePct(value, previousValue)
        : null,
  };
}

function getOrderPeriodCounts(from: string, to: string) {
  const db = getDb();

  const createdRow = db
    .select({
      total: sql<number>`count(*)`,
      pending: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} IN ('PENDING', 'CONTACTING_CUSTOMER') THEN 1 ELSE 0 END), 0)`,
      confirmed: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} IN ('CONFIRMED', 'DISPATCHED', 'RETURNED') THEN 1 ELSE 0 END), 0)`,
    })
    .from(orders)
    .where(sql`date(datetime(${orders.importedDate}, '+330 minutes')) BETWEEN ${from} AND ${to}`)
    .get();

  const cancelledRow = db
    .select({
      count: sql<number>`count(*)`,
    })
    .from(orders)
    .where(
      and(
        eq(orders.status, 'CANCELLED'),
        sql`date(datetime(COALESCE(${orders.cancelledAt}, ${orders.updatedDate}), '+330 minutes')) BETWEEN ${from} AND ${to}`,
      ),
    )
    .get();

  return {
    total: createdRow?.total ?? 0,
    pending: createdRow?.pending ?? 0,
    confirmed: createdRow?.confirmed ?? 0,
    cancelled: cancelledRow?.count ?? 0,
  };
}

export function getDashboardOverview(params?: {
  from?: string;
  to?: string;
}): DashboardOverviewResponse {
  const today = getColomboTodayDate();
  const from = params?.from || `${today.slice(0, 7)}-01`;
  const to = params?.to || today;

  const dayCount = diffDaysInclusive(from, to);
  const previousTo = addDaysUTC(from, -1);
  const previousFrom = addDaysUTC(from, -dayCount);
  const groupBy = pickGroupBy(dayCount);

  const currentReport = getFinanceReportSummary({ dateFrom: from, dateTo: to, groupBy });
  const previousReport = getFinanceReportSummary({
    dateFrom: previousFrom,
    dateTo: previousTo,
    groupBy,
  });

  const currentOrders = getOrderPeriodCounts(from, to);
  const previousOrders = getOrderPeriodCounts(previousFrom, previousTo);

  const dispatched = currentReport.counts.dispatchedOrders;
  const prevDispatched = previousReport.counts.dispatchedOrders;
  const returned = currentReport.counts.returnedOrders;
  const prevReturned = previousReport.counts.returnedOrders;

  const returnRatePct =
    dispatched === 0 ? 0 : Math.round((returned / dispatched) * 1000) / 10;
  const prevReturnRatePct =
    prevDispatched === 0 ? 0 : Math.round((prevReturned / prevDispatched) * 1000) / 10;

  // Attention items (current counts + range-based financial/return alerts)
  const db = getDb();
  const currentStatusRow = db
    .select({
      pendingConfirmationCount: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} IN ('PENDING', 'CONTACTING_CUSTOMER') THEN 1 ELSE 0 END), 0)`,
      awaitingDispatchCount: sql<number>`COALESCE(SUM(CASE WHEN ${orders.status} = 'CONFIRMED' THEN 1 ELSE 0 END), 0)`,
    })
    .from(orders)
    .get();

  const settings = getOrCreateFinanceSettingsSqlite();
  const lowStockThreshold = settings.lowStockThreshold;

  const lowStockCountRow = db
    .select({ count: sql<number>`count(*)` })
    .from(products)
    .where(lte(products.stockQuantity, lowStockThreshold))
    .get();

  const lowStockProducts = db
    .select({
      id: products.id,
      name: products.name,
      stockQuantity: products.stockQuantity,
    })
    .from(products)
    .where(lte(products.stockQuantity, lowStockThreshold))
    .orderBy(asc(products.stockQuantity), asc(products.name))
    .limit(3)
    .all();

  // Top 5 best-selling products by dispatched quantity in range
  const topProductRows = db
    .select({
      productName: orders.product,
      quantity: sql<number>`COALESCE(SUM(${orders.quantity}), 0)`,
      revenueCents: sql<number>`COALESCE(SUM(${orders.orderAmountCents}), 0)`,
    })
    .from(orders)
    .where(
      and(
        isNotNull(orders.dispatchedAt),
        sql`date(datetime(${orders.dispatchedAt}, '+330 minutes')) BETWEEN ${from} AND ${to}`,
      ),
    )
    .groupBy(orders.product)
    .orderBy(
      sql`COALESCE(SUM(${orders.quantity}), 0) DESC`,
      sql`COALESCE(SUM(${orders.orderAmountCents}), 0) DESC`,
      asc(orders.product),
    )
    .limit(5)
    .all();

  const profitByProduct = new Map<string, number>();
  if (topProductRows.length > 0) {
    const productNames = topProductRows.map((r) => r.productName);
    const profitRows = db
      .select({
        productName: orders.product,
        profitCents: sql<number>`COALESCE(SUM(CASE WHEN ${financeEntries.type} = 'INCOME' THEN ${financeEntries.amountCents} ELSE -${financeEntries.amountCents} END), 0)`,
        entryCount: sql<number>`count(${financeEntries.id})`,
      })
      .from(orders)
      .innerJoin(
        financeEntries,
        and(
          eq(financeEntries.orderId, orders.id),
          eq(financeEntries.source, 'ORDER_DISPATCH'),
        ),
      )
      .where(
        and(
          isNotNull(orders.dispatchedAt),
          sql`date(datetime(${orders.dispatchedAt}, '+330 minutes')) BETWEEN ${from} AND ${to}`,
          inArray(orders.product, productNames),
        ),
      )
      .groupBy(orders.product)
      .all();

    for (const row of profitRows) {
      if (row.entryCount > 0) {
        profitByProduct.set(row.productName, Math.round(row.profitCents));
      }
    }
  }

  const topProducts: DashboardTopProduct[] = topProductRows.map((row) => ({
    productName: row.productName,
    quantity: Math.round(row.quantity),
    revenueCents: Math.round(row.revenueCents),
    profitCents: profitByProduct.get(row.productName) ?? null,
  }));

  return {
    from,
    to,
    previousFrom,
    previousTo,
    groupBy,
    kpis: {
      totalOrders: makeKpi(currentOrders.total, previousOrders.total),
      pendingOrders: makeKpi(currentOrders.pending, previousOrders.pending),
      dispatchedOrders: makeKpi(dispatched, prevDispatched),
      returnRatePct: makeKpi(returnRatePct, prevReturnRatePct),
      incomeCents: makeKpi(
        currentReport.totals.incomeCents,
        previousReport.totals.incomeCents,
      ),
      expensesCents: makeKpi(
        currentReport.totals.expensesCents,
        previousReport.totals.expensesCents,
      ),
      netProfitCents: makeKpi(
        currentReport.totals.profitCents,
        previousReport.totals.profitCents,
      ),
      profitMarginPct: makeMarginKpi(
        currentReport.totals.incomeCents,
        currentReport.totals.profitCents,
        previousReport.totals.incomeCents,
        previousReport.totals.profitCents,
      ),
    },
    attention: {
      pendingConfirmationCount: currentStatusRow?.pendingConfirmationCount ?? 0,
      awaitingDispatchCount: currentStatusRow?.awaitingDispatchCount ?? 0,
      lowStockThreshold,
      lowStockCount: lowStockCountRow?.count ?? 0,
      lowStockProducts,
      expensesExceedIncome:
        currentReport.totals.expensesCents > currentReport.totals.incomeCents,
      returnRatePct,
      highReturnRate: returnRatePct > RETURN_RATE_ALERT_THRESHOLD_PCT,
    },
    series: currentReport.timeSeries,
    funnel: {
      total: currentOrders.total,
      confirmed: currentOrders.confirmed,
      dispatched,
      returned,
      cancelled: currentOrders.cancelled,
    },
    topProducts,
    expenseCategories: currentReport.expensesByCategory,
  };
}
