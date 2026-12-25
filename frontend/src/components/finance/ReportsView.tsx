import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DesktopRuntimeConfig,
  FinanceReportSummary,
  ReportGroupBy,
} from '@toms/shared';
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { fetchFinanceReportSummaryApi } from '@/services/apiClient';
import { getColomboPresetRange, ReportDatePreset } from '@/utils/colomboDates';
import { formatCurrencyLKR } from '@/utils/formatters';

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
  const [groupBy, setGroupBy] = useState<ReportGroupBy>('day');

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

  const maxAbsProfitCents = useMemo(() => {
    if (!report || report.timeSeries.length === 0) return 0;
    return report.timeSeries.reduce(
      (max, bucket) => Math.max(max, Math.abs(bucket.profitCents)),
      0,
    );
  }, [report]);

  const isEmptyReport =
    report !== null &&
    report.totals.incomeCents === 0 &&
    report.totals.expensesCents === 0 &&
    report.incomeByCategory.length === 0 &&
    report.expensesByCategory.length === 0 &&
    report.counts.dispatchedOrders === 0 &&
    report.counts.returnedOrders === 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Date presets">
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
              <div className="inline-flex rounded-lg border border-border bg-muted p-0.5" role="group" aria-label="Group by">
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

          <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
            <div>
              <label htmlFor="report-date-from" className="block text-xs font-medium text-muted-foreground">
                From (Asia/Colombo)
              </label>
              <input
                id="report-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setPreset('custom');
                  setDateFrom(e.target.value);
                }}
                className="mt-1 rounded-lg border border-input bg-surface px-3 py-1.5 text-sm text-foreground tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-ring/20"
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
                  setPreset('custom');
                  setDateTo(e.target.value);
                }}
                className="mt-1 rounded-lg border border-input bg-surface px-3 py-1.5 text-sm text-foreground tabular-nums focus:border-brand focus:outline-none focus:ring-2 focus:ring-ring/20"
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
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading finance report…
          </CardContent>
        </Card>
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Income</p>
                <p className="mt-1 text-lg font-bold text-success tabular-nums">
                  {centsToLkr(report.totals.incomeCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Dispatched: {report.counts.dispatchedOrders}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Expenses</p>
                <p className="mt-1 text-lg font-bold text-destructive tabular-nums">
                  {centsToLkr(report.totals.expensesCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Product Cost: {centsToLkr(report.highlights.productCostTotalCents)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Profit</p>
                <p
                  className={`mt-1 text-lg font-bold tabular-nums ${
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
                <p className="text-xs font-medium text-muted-foreground">Ads</p>
                <p className="mt-1 text-lg font-bold text-foreground tabular-nums">
                  {centsToLkr(report.highlights.adsTotalCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">Included in expenses</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Return Loss</p>
                <p className="mt-1 text-lg font-bold text-warning tabular-nums">
                  {centsToLkr(report.returnLoss.totalCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Returns: {report.counts.returnedOrders} ({report.counts.returnedResellableOrders}{' '}
                  resellable, {report.counts.returnedDamagedOrders} damaged)
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">Stock Value</p>
                <p className="mt-1 text-lg font-bold text-brand tabular-nums">
                  {centsToLkr(report.currentStockValueCents)}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                  Purchases (info): {centsToLkr(report.stockPurchases.totalCents)}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 text-xs text-muted-foreground tabular-nums">
              <span>
                <strong className="text-foreground">Return Loss Breakdown:</strong> Damaged Product
                Cost {centsToLkr(report.returnLoss.damagedProductCostCents)} + Return Courier{' '}
                {centsToLkr(report.returnLoss.returnCourierCents)}
              </span>
              <span>
                <strong className="text-foreground">Stock Purchases (Info Only):</strong>{' '}
                {centsToLkr(report.stockPurchases.totalCents)} (Unpaid:{' '}
                {centsToLkr(report.stockPurchases.unpaidTotalCents)})
              </span>
            </CardContent>
          </Card>

          {isEmptyReport && (
            <Card>
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                No income, expense, or order activity recorded for {report.dateFrom} to{' '}
                {report.dateTo}.
              </CardContent>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-foreground">Income by Category</h2>
                <p className="text-xs text-muted-foreground">Net of reversal entries</p>
              </CardHeader>
              <CardContent className="p-0">
                {report.incomeByCategory.length === 0 ? (
                  <p className="p-5 text-center text-sm text-muted-foreground">No income entries in range.</p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/70 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2.5">Category</th>
                        <th className="px-5 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {report.incomeByCategory.map((item) => (
                        <tr key={item.category} className="hover:bg-muted/40">
                          <td className="px-5 py-2.5 font-medium text-foreground">{item.category}</td>
                          <td className="px-5 py-2.5 text-right font-mono text-success tabular-nums">
                            {centsToLkr(item.amountCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-foreground">Expenses by Category</h2>
                <p className="text-xs text-muted-foreground">Net of reversal entries</p>
              </CardHeader>
              <CardContent className="p-0">
                {report.expensesByCategory.length === 0 ? (
                  <p className="p-5 text-center text-sm text-muted-foreground">
                    No expense entries in range.
                  </p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border bg-muted/70 text-[11px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-5 py-2.5">Category</th>
                        <th className="px-5 py-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {report.expensesByCategory.map((item) => (
                        <tr key={item.category} className="hover:bg-muted/40">
                          <td className="px-5 py-2.5 font-medium text-foreground">{item.category}</td>
                          <td className="px-5 py-2.5 text-right font-mono text-destructive tabular-nums">
                            {centsToLkr(item.amountCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold text-foreground">Profit Over Time</h2>
              <p className="text-xs text-muted-foreground">
                Grouped by {groupBy} in Asia/Colombo ({report.dateFrom} to {report.dateTo})
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              {report.timeSeries.length > 0 && (
                <div className="space-y-2" aria-label="Profit bar chart">
                  {report.timeSeries.map((bucket) => {
                    const widthPct =
                      maxAbsProfitCents > 0
                        ? Math.round((Math.abs(bucket.profitCents) / maxAbsProfitCents) * 100)
                        : 0;
                    return (
                      <div key={bucket.period} className="grid grid-cols-12 items-center gap-3 text-xs">
                        <span className="col-span-3 truncate font-mono text-muted-foreground tabular-nums">
                          {bucket.label}
                        </span>
                        <div className="col-span-6 h-3 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full ${
                              bucket.profitCents >= 0 ? 'bg-success' : 'bg-destructive'
                            }`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                        <span
                          className={`col-span-3 text-right font-mono font-medium tabular-nums ${
                            bucket.profitCents >= 0 ? 'text-foreground' : 'text-destructive'
                          }`}
                        >
                          {centsToLkr(bucket.profitCents)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="overflow-x-auto border-t border-border pt-4">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/70 text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2.5">Period</th>
                      <th className="px-4 py-2.5 text-right">Income</th>
                      <th className="px-4 py-2.5 text-right">Expenses</th>
                      <th className="px-4 py-2.5 text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {report.timeSeries.map((bucket) => (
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
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
