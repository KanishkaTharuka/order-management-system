import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  DesktopRuntimeConfig,
  FinanceReportSummary,
  ReportGroupBy,
} from '@privateprofit/shared';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Package,
  Percent,
  RefreshCw,
  RotateCcw,
  Wallet,
} from 'lucide-react';
import type { ReportProfitChartPoint } from '@/components/dashboard/DashboardCharts';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { fetchFinanceReportSummaryApi } from '@/services/apiClient';
import { getColomboPresetRange, ReportDatePreset } from '@/utils/colomboDates';
import { formatCurrencyLKR } from '@/utils/formatters';

const LazyProfitOverTimeChart = lazy(() =>
  import('@/components/dashboard/DashboardCharts').then((m) => ({
    default: m.ProfitOverTimeChart,
  })),
);

interface ReportsViewProps {
  runtimeConfig: DesktopRuntimeConfig | null;
  dbConnected: boolean;
  companyName?: string;
}

const PRESET_BUTTONS: { id: Exclude<ReportDatePreset, 'custom'>; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'this_week', label: 'This week' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
];

const GROUP_OPTIONS: { id: ReportGroupBy; label: string }[] = [
  { id: 'day', label: 'Daily' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
];

function centsToLkr(cents: number): string {
  return formatCurrencyLKR(cents / 100);
}

function centsToDecimal(cents: number): string {
  return (cents / 100).toFixed(2);
}

function countDaysInclusive(dateFrom: string, dateTo: string): number {
  const [y1, m1, d1] = dateFrom.split('-').map(Number);
  const [y2, m2, d2] = dateTo.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 1;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  if (t2 < t1) return 1;
  return Math.floor((t2 - t1) / (24 * 60 * 60 * 1000)) + 1;
}

function recommendGroupBy(dateFrom: string, dateTo: string): ReportGroupBy {
  const days = countDaysInclusive(dateFrom, dateTo);
  if (days <= 31) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

function formatShortPeriodLabel(label: string, groupBy: ReportGroupBy): string {
  if (groupBy === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(label)) {
    return label.slice(5);
  }
  return label;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildReportCsv(report: FinanceReportSummary, companyName?: string): string {
  const reportTitle = companyName?.trim()
    ? `${companyName.trim()} — Finance Report`
    : 'PrivateProfit Finance Report';
  const rows: (string | number)[][] = [
    [reportTitle, `${report.dateFrom} to ${report.dateTo}`, `Group: ${report.groupBy}`],
    [],
    ['Summary', 'Amount (LKR)'],
    ['Total Income', centsToDecimal(report.totals.incomeCents)],
    ['Total Expenses', centsToDecimal(report.totals.expensesCents)],
    ['Profit', centsToDecimal(report.totals.profitCents)],
    ['Ads Total', centsToDecimal(report.highlights.adsTotalCents)],
    ['Packaging Total', centsToDecimal(report.highlights.packagingTotalCents)],
    ['Product Cost Total', centsToDecimal(report.highlights.productCostTotalCents)],
    ['Return Loss (Damaged Product Cost)', centsToDecimal(report.returnLoss.damagedProductCostCents)],
    ['Return Loss (Return Courier)', centsToDecimal(report.returnLoss.returnCourierCents)],
    ['Return Loss Total', centsToDecimal(report.returnLoss.totalCents)],
    ['Stock Purchases (Info Only)', centsToDecimal(report.stockPurchases.totalCents)],
    ['Unpaid Stock Purchases', centsToDecimal(report.stockPurchases.unpaidTotalCents)],
    ['Current Stock Value', centsToDecimal(report.currentStockValueCents)],
    [],
    ['Order Counts', 'Count'],
    ['Dispatched Orders', report.counts.dispatchedOrders],
    ['Returned Orders (Total)', report.counts.returnedOrders],
    ['Returned Orders (Resellable)', report.counts.returnedResellableOrders],
    ['Returned Orders (Damaged)', report.counts.returnedDamagedOrders],
    [],
    ['Income by Category', 'Amount (LKR)'],
    ...report.incomeByCategory.map((item) => [item.category, centsToDecimal(item.amountCents)]),
    [],
    ['Expenses by Category', 'Amount (LKR)'],
    ...report.expensesByCategory.map((item) => [item.category, centsToDecimal(item.amountCents)]),
    [],
    ['Period', 'Income (LKR)', 'Expenses (LKR)', 'Profit (LKR)'],
    ...report.timeSeries.map((bucket) => [
      bucket.label,
      centsToDecimal(bucket.incomeCents),
      centsToDecimal(bucket.expensesCents),
      centsToDecimal(bucket.profitCents),
    ]),
  ];

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

export function ReportsView({ runtimeConfig, dbConnected, companyName }: ReportsViewProps) {
  const initialRange = useMemo(() => getColomboPresetRange('this_month'), []);
  const [preset, setPreset] = useState<ReportDatePreset>('this_month');
  const [dateFrom, setDateFrom] = useState(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState(initialRange.dateTo);
  const [groupBy, setGroupBy] = useState<ReportGroupBy>(() =>
    recommendGroupBy(initialRange.dateFrom, initialRange.dateTo),
  );
  const [showEmptyPeriods, setShowEmptyPeriods] = useState(false);

  const [report, setReport] = useState<FinanceReportSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!dbConnected || !runtimeConfig) return;
    if (!dateFrom || !dateTo) {
      setError('Please select both From and To dates.');
      return;
    }
    if (dateFrom > dateTo) {
      setError('From date must be on or before To date.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await fetchFinanceReportSummaryApi(runtimeConfig, {
        dateFrom,
        dateTo,
        groupBy,
      });
      setReport(data);
    } catch (err) {
      setError((err as Error).message || 'Failed to load finance report.');
    } finally {
      setLoading(false);
    }
  }, [dbConnected, dateFrom, dateTo, groupBy, runtimeConfig]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handlePresetClick = (nextPreset: Exclude<ReportDatePreset, 'custom'>) => {
    const range = getColomboPresetRange(nextPreset);
    setPreset(nextPreset);
    setDateFrom(range.dateFrom);
    setDateTo(range.dateTo);
    setGroupBy(recommendGroupBy(range.dateFrom, range.dateTo));
  };

  const handleExportCsv = () => {
    if (!report) return;
    const csv = buildReportCsv(report, companyName);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `privateprofit-finance-report-${report.dateFrom}-to-${report.dateTo}-${report.groupBy}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const chartData = useMemo<ReportProfitChartPoint[]>(() => {
    if (!report) return [];
    let runningCents = 0;
    return report.timeSeries.map((bucket) => {
      runningCents += bucket.profitCents;
      return {
        period: bucket.period,
        label: bucket.label,
        shortLabel: formatShortPeriodLabel(bucket.label, report.groupBy),
        incomeLkr: bucket.incomeCents / 100,
        expensesLkr: bucket.expensesCents / 100,
        profitLkr: bucket.profitCents / 100,
        cumulativeProfitLkr: runningCents / 100,
      };
    });
  }, [report]);

  const visiblePeriods = useMemo(() => {
    if (!report) return [];
    if (showEmptyPeriods) return report.timeSeries;
    return report.timeSeries.filter(
      (b) => b.incomeCents !== 0 || b.expensesCents !== 0 || b.profitCents !== 0,
    );
  }, [report, showEmptyPeriods]);

  const marginDisplay = useMemo(() => {
    if (!report || report.totals.incomeCents <= 0) return '—';
    return `${((report.totals.profitCents / report.totals.incomeCents) * 100).toFixed(1)}%`;
  }, [report]);

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date presets">
              {PRESET_BUTTONS.map((btn) => (
                <Button
                  key={btn.id}
                  type="button"
                  size="sm"
                  variant={preset === btn.id ? 'primary' : 'outline'}
                  onClick={() => handlePresetClick(btn.id)}
                >
                  {btn.label}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant={preset === 'custom' ? 'primary' : 'outline'}
                onClick={() => setPreset('custom')}
              >
                Custom
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-border bg-muted p-0.5"
                role="group"
                aria-label="Group by"
              >
                {GROUP_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGroupBy(opt.id)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      groupBy === opt.id
                        ? 'bg-surface text-foreground shadow-soft'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadReport()}
                disabled={loading || !dbConnected}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleExportCsv}
                disabled={!report || loading}
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 border-t border-border/70 pt-3">
            <div>
              <label htmlFor="report-date-from" className="block text-xs font-medium text-muted-foreground">
                From (Asia/Colombo)
              </label>
              <input
                id="report-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setPreset('custom');
                  setDateFrom(nextFrom);
                  if (nextFrom && dateTo && nextFrom <= dateTo) {
                    setGroupBy(recommendGroupBy(nextFrom, dateTo));
                  }
                }}
                className="mt-1 h-9 rounded-lg border border-input bg-surface px-3 py-1.5 text-sm text-foreground tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-ring/20"
              />
            </div>
            <div>
              <label htmlFor="report-date-to" className="block text-xs font-medium text-muted-foreground">
                To (Asia/Colombo)
              </label>
              <input
                id="report-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  const nextTo = e.target.value;
                  setPreset('custom');
                  setDateTo(nextTo);
                  if (dateFrom && nextTo && dateFrom <= nextTo) {
                    setGroupBy(recommendGroupBy(dateFrom, nextTo));
                  }
                }}
                className="mt-1 h-9 rounded-lg border border-input bg-surface px-3 py-1.5 text-sm text-foreground tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-ring/20"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {!dbConnected && (
        <Card>
          <CardContent className="p-6 text-center text-sm text-warning">
            Local database is not ready. Check Settings to view finance reports.
          </CardContent>
        </Card>
      )}

      {error && (
        <Card className="border-destructive-border bg-destructive-soft">
          <CardContent className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
            <span>{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void loadReport()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {loading && !report && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-[340px] w-full rounded-xl" />
        </div>
      )}

      {report && (
        <>
          {report.totals.incomeCents === 0 &&
            report.totals.expensesCents === 0 &&
            report.counts.dispatchedOrders === 0 && (
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-muted-foreground">
                  <span>
                    No income, expenses, or dispatched orders recorded for this date range yet.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handlePresetClick('last_month')}
                  >
                    Check Last Month
                  </Button>
                </CardContent>
              </Card>
            )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">Income</p>
                  <ArrowUpRight className="h-4 w-4 text-success" />
                </div>
                <p className="mt-1.5 text-xl font-semibold tracking-tight text-success tabular-nums">
                  {centsToLkr(report.totals.incomeCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Dispatched orders: {report.counts.dispatchedOrders}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">Expenses</p>
                  <ArrowDownRight className="h-4 w-4 text-destructive" />
                </div>
                <p className="mt-1.5 text-xl font-semibold tracking-tight text-destructive tabular-nums">
                  {centsToLkr(report.totals.expensesCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Ads: {centsToLkr(report.highlights.adsTotalCents)} · Product: {centsToLkr(report.highlights.productCostTotalCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">Net Profit</p>
                  <Wallet className="h-4 w-4 text-muted-foreground" />
                </div>
                <p
                  className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums ${
                    report.totals.profitCents >= 0 ? 'text-foreground' : 'text-destructive'
                  }`}
                >
                  {centsToLkr(report.totals.profitCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Packaging: {centsToLkr(report.highlights.packagingTotalCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-muted-foreground">Margin</p>
                  <Percent className="h-4 w-4 text-brand" />
                </div>
                <p
                  className={`mt-1.5 text-xl font-semibold tracking-tight tabular-nums ${
                    report.totals.profitCents >= 0 ? 'text-foreground' : 'text-destructive'
                  }`}
                >
                  {marginDisplay}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Returns: {report.counts.returnedOrders} ({report.counts.returnedDamagedOrders} damaged)
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-foreground">Profit Over Time</h2>
                <p className="text-xs text-muted-foreground tabular-nums">
                  Grouped by {report.groupBy} in Asia/Colombo ({report.dateFrom} to {report.dateTo})
                </p>
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {report.timeSeries.length} {report.timeSeries.length === 1 ? 'period' : 'periods'}
              </span>
            </CardHeader>
            <CardContent>
              {chartData.length === 0 ? (
                <div className="flex h-[300px] items-center justify-center text-sm text-muted-foreground">
                  No period data available for this range.
                </div>
              ) : (
                <Suspense fallback={<Skeleton className="h-[300px] w-full rounded-lg" />}>
                  <LazyProfitOverTimeChart data={chartData} />
                </Suspense>
              )}
            </CardContent>
          </Card>

          <Tabs defaultValue="periods" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TabsList>
                <TabsTrigger value="periods">Periods</TabsTrigger>
                <TabsTrigger value="categories">Categories</TabsTrigger>
                <TabsTrigger value="returns">Returns &amp; Loss</TabsTrigger>
                <TabsTrigger value="stock">Stock</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="periods">
              <Card>
                <CardHeader className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Period Breakdown</h3>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Showing {visiblePeriods.length} of {report.timeSeries.length} periods
                    </p>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                    <input
                      type="checkbox"
                      checked={showEmptyPeriods}
                      onChange={(e) => setShowEmptyPeriods(e.target.checked)}
                      className="h-4 w-4 rounded border-border accent-brand"
                    />
                    Show empty periods
                  </label>
                </CardHeader>

                <CardContent className="p-0">
                  {visiblePeriods.length === 0 ? (
                    <div className="px-5 py-10 text-center text-sm text-muted-foreground">
                      No periods with activity in this range. Enable &ldquo;Show empty periods&rdquo; to inspect all buckets.
                    </div>
                  ) : (
                    <div className="max-h-[420px] overflow-auto">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                          <tr>
                            <th className="px-4 py-2.5">Period</th>
                            <th className="px-4 py-2.5 text-right">Income</th>
                            <th className="px-4 py-2.5 text-right">Expenses</th>
                            <th className="px-4 py-2.5 text-right">Profit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {visiblePeriods.map((bucket) => (
                            <tr key={bucket.period} className="hover:bg-muted/40">
                              <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground tabular-nums">
                                {bucket.label}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono text-success tabular-nums">
                                {centsToLkr(bucket.incomeCents)}
                              </td>
                              <td className="px-4 py-2.5 text-right font-mono text-destructive tabular-nums">
                                {centsToLkr(bucket.expensesCents)}
                              </td>
                              <td
                                className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                                  bucket.profitCents >= 0 ? 'text-foreground' : 'text-destructive'
                                }`}
                              >
                                {centsToLkr(bucket.profitCents)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="sticky bottom-0 z-10 border-t border-border bg-muted/95 text-xs font-semibold backdrop-blur-sm">
                          <tr>
                            <td className="px-4 py-2.5 text-foreground">Total</td>
                            <td className="px-4 py-2.5 text-right font-mono text-success tabular-nums">
                              {centsToLkr(report.totals.incomeCents)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-destructive tabular-nums">
                              {centsToLkr(report.totals.expensesCents)}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                                report.totals.profitCents >= 0 ? 'text-foreground' : 'text-destructive'
                              }`}
                            >
                              {centsToLkr(report.totals.profitCents)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="categories">
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <h3 className="text-base font-semibold text-foreground">Income by Category</h3>
                    <p className="text-xs text-muted-foreground">Net of reversal entries</p>
                  </CardHeader>
                  <CardContent className="p-0">
                    {report.incomeByCategory.length === 0 ? (
                      <p className="p-5 text-center text-sm text-muted-foreground">
                        No income entries in range.
                      </p>
                    ) : (
                      <div className="max-h-[420px] overflow-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                            <tr>
                              <th className="px-5 py-2.5">Category</th>
                              <th className="px-5 py-2.5 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/70">
                            {report.incomeByCategory.map((item) => (
                              <tr key={item.category} className="hover:bg-muted/40">
                                <td className="px-5 py-2.5 font-medium text-foreground">
                                  {item.category}
                                </td>
                                <td className="px-5 py-2.5 text-right font-mono text-success tabular-nums">
                                  {centsToLkr(item.amountCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <h3 className="text-base font-semibold text-foreground">Expenses by Category</h3>
                    <p className="text-xs text-muted-foreground">Net of reversal entries</p>
                  </CardHeader>
                  <CardContent className="p-0">
                    {report.expensesByCategory.length === 0 ? (
                      <p className="p-5 text-center text-sm text-muted-foreground">
                        No expense entries in range.
                      </p>
                    ) : (
                      <div className="max-h-[420px] overflow-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                            <tr>
                              <th className="px-5 py-2.5">Category</th>
                              <th className="px-5 py-2.5 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/70">
                            {report.expensesByCategory.map((item) => (
                              <tr key={item.category} className="hover:bg-muted/40">
                                <td className="px-5 py-2.5 font-medium text-foreground">
                                  {item.category}
                                </td>
                                <td className="px-5 py-2.5 text-right font-mono text-destructive tabular-nums">
                                  {centsToLkr(item.amountCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="returns">
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 text-warning" />
                      <h3 className="text-base font-semibold text-foreground">Return Loss Breakdown</h3>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Damaged product cost plus return courier fees
                    </p>
                  </CardHeader>
                  <CardContent className="divide-y divide-border/70 p-0">
                    <div className="flex items-center justify-between px-5 py-3 text-sm">
                      <span className="text-muted-foreground">Damaged Product Cost</span>
                      <span className="font-mono font-medium text-foreground tabular-nums">
                        {centsToLkr(report.returnLoss.damagedProductCostCents)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-5 py-3 text-sm">
                      <span className="text-muted-foreground">Return Courier Fees</span>
                      <span className="font-mono font-medium text-foreground tabular-nums">
                        {centsToLkr(report.returnLoss.returnCourierCents)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-muted/40 px-5 py-3 text-sm font-semibold">
                      <span className="text-foreground">Total Return Loss</span>
                      <span className="font-mono text-warning tabular-nums">
                        {centsToLkr(report.returnLoss.totalCents)}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <h3 className="text-base font-semibold text-foreground">Order &amp; Return Counts</h3>
                    <p className="text-xs text-muted-foreground">
                      Dispatched and returned orders in selected range
                    </p>
                  </CardHeader>
                  <CardContent className="divide-y divide-border/70 p-0">
                    <div className="flex items-center justify-between px-5 py-3 text-sm">
                      <span className="text-muted-foreground">Dispatched Orders</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {report.counts.dispatchedOrders}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-5 py-3 text-sm">
                      <span className="text-muted-foreground">Returned Orders (Total)</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {report.counts.returnedOrders}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-5 py-3 text-sm">
                      <span className="text-muted-foreground">Resellable Returns</span>
                      <span className="font-mono font-medium text-success tabular-nums">
                        {report.counts.returnedResellableOrders}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-5 py-3 text-sm">
                      <span className="text-muted-foreground">Damaged Returns</span>
                      <span className="font-mono font-medium text-destructive tabular-nums">
                        {report.counts.returnedDamagedOrders}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>

            <TabsContent value="stock">
              <div className="grid gap-4 sm:grid-cols-3">
                <Card>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-medium text-muted-foreground">Current Stock Value</p>
                      <Package className="h-4 w-4 text-brand" />
                    </div>
                    <p className="mt-1.5 text-xl font-semibold text-brand tabular-nums">
                      {centsToLkr(report.currentStockValueCents)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Live inventory valuation at latest cost
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-muted-foreground">
                      Stock Purchases (Info Only)
                    </p>
                    <p className="mt-1.5 text-xl font-semibold text-foreground tabular-nums">
                      {centsToLkr(report.stockPurchases.totalCents)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Excluded from P&amp;L expenses until sold
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <p className="text-xs font-medium text-muted-foreground">
                      Unpaid Stock Purchases
                    </p>
                    <p className="mt-1.5 text-xl font-semibold text-warning tabular-nums">
                      {centsToLkr(report.stockPurchases.unpaidTotalCents)}
                    </p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Pending supplier settlement in range
                    </p>
                  </CardContent>
                </Card>
              </div>
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
