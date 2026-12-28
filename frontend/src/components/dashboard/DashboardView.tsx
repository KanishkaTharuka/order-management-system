import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Layers,
  Package,
  Percent,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  DashboardDatePreset,
  DashboardOverviewResponse,
  DashboardStats,
  DesktopRuntimeConfig,
  OrderPriority,
  OrderRecord,
  OrderStatus,
  RETURN_RATE_ALERT_THRESHOLD_PCT,
} from '@privateprofit/shared';
import { NavSectionId } from '@/components/layout/Sidebar';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/FormControls';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatCard } from '@/components/ui/StatCard';
import { useTheme } from '@/hooks/useTheme';
import { fetchDashboardOverviewApi } from '@/services/apiClient';
import { getColomboPresetRange, getColomboTodayDate } from '@/utils/colomboDates';
import { cn, formatCurrencyLKR } from '@/utils/formatters';

const DONUT_COLORS_LIGHT = [
  '#ed352b',
  '#b91c1c',
  '#d97706',
  '#2563eb',
  '#7c3aed',
  '#0d9488',
  '#db2777',
  '#64748b',
];

const DONUT_COLORS_DARK = [
  '#f85249',
  '#ef4444',
  '#f59e0b',
  '#60a5fa',
  '#a78bfa',
  '#2dd4bf',
  '#f472b6',
  '#94a3b8',
];

const LazyIncomeExpenseChart = lazy(() =>
  import('./DashboardCharts').then((m) => ({ default: m.IncomeExpenseComposedChart })),
);

const LazyExpenseDonutChart = lazy(() =>
  import('./DashboardCharts').then((m) => ({ default: m.ExpenseCategoryDonutChart })),
);

interface DashboardViewProps {
  stats?: DashboardStats;
  orders?: OrderRecord[];
  runtimeConfig?: DesktopRuntimeConfig | null;
  dbConnected?: boolean;
  onNavigate: (section: NavSectionId) => void;
  onQuickFilter?: (opts: { status?: OrderStatus | 'ALL'; priority?: OrderPriority | 'ALL' }) => void;
  onSelectOrder?: (order: OrderRecord) => void;
}

const PRESET_OPTIONS: Array<{ id: DashboardDatePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'last_7_days', label: 'Last 7 days' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'custom', label: 'Custom' },
];

function centsToLkr(cents: number): string {
  return formatCurrencyLKR(cents / 100);
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" data-testid="dashboard-skeleton">
      <Skeleton className="h-24 w-full rounded-xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-72 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function DashboardView({
  runtimeConfig,
  dbConnected = false,
  onNavigate,
  onQuickFilter,
}: DashboardViewProps) {
  const { resolvedTheme } = useTheme();
  const donutColors = resolvedTheme === 'dark' ? DONUT_COLORS_DARK : DONUT_COLORS_LIGHT;

  const initialRange = useMemo(() => getColomboPresetRange('this_month'), []);
  const [preset, setPreset] = useState<DashboardDatePreset>('this_month');
  const [dateFrom, setDateFrom] = useState<string>(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState<string>(initialRange.dateTo);
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [alertsOpen, setAlertsOpen] = useState<boolean>(false);

  const loadOverview = useCallback(async () => {
    if (!runtimeConfig || !dbConnected) return;
    if (!dateFrom || !dateTo || dateFrom > dateTo) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDashboardOverviewApi(runtimeConfig, {
        from: dateFrom,
        to: dateTo,
      });
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, [runtimeConfig, dbConnected, dateFrom, dateTo]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handlePresetClick = (nextPreset: DashboardDatePreset) => {
    setPreset(nextPreset);
    if (nextPreset !== 'custom') {
      const range = getColomboPresetRange(nextPreset);
      setDateFrom(range.dateFrom);
      setDateTo(range.dateTo);
    }
  };

  const todayColombo = getColomboTodayDate();

  const attentionItems = useMemo(() => {
    if (!overview) return [];
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      tone: 'amber' | 'danger' | 'info';
      onClick: () => void;
    }> = [];

    const { attention } = overview;
    if (attention.pendingConfirmationCount > 0) {
      items.push({
        id: 'pending-confirm',
        title: `${attention.pendingConfirmationCount} order${attention.pendingConfirmationCount === 1 ? '' : 's'} waiting to be confirmed`,
        detail: 'Pending or contacting customer',
        tone: 'amber',
        onClick: () => onNavigate('pending'),
      });
    }
    if (attention.awaitingDispatchCount > 0) {
      items.push({
        id: 'awaiting-dispatch',
        title: `${attention.awaitingDispatchCount} confirmed order${attention.awaitingDispatchCount === 1 ? '' : 's'} waiting to be dispatched`,
        detail: 'Ready for dispatch',
        tone: 'info',
        onClick: () => onNavigate('confirmed'),
      });
    }
    if (attention.lowStockCount > 0) {
      const names = attention.lowStockProducts
        .slice(0, 3)
        .map((p) => `${p.name} (${p.stockQuantity})`)
        .join(', ');
      items.push({
        id: 'low-stock',
        title: `${attention.lowStockCount} low-stock product${attention.lowStockCount === 1 ? '' : 's'} (<= ${attention.lowStockThreshold})`,
        detail: names,
        tone: 'amber',
        onClick: () => onNavigate('products'),
      });
    }
    if (attention.expensesExceedIncome) {
      items.push({
        id: 'expenses-exceed-income',
        title: 'Expenses exceed income in this period',
        detail: `${centsToLkr(overview.kpis.expensesCents.value)} expenses vs ${centsToLkr(overview.kpis.incomeCents.value)} income`,
        tone: 'danger',
        onClick: () => onNavigate('expenses'),
      });
    }
    if (attention.highReturnRate) {
      items.push({
        id: 'high-return-rate',
        title: `Return rate is ${attention.returnRatePct.toFixed(1)}% (above ${RETURN_RATE_ALERT_THRESHOLD_PCT}%)`,
        detail: 'Review returned orders in this range',
        tone: 'danger',
        onClick: () => onNavigate('returned'),
      });
    }
    return items;
  }, [overview, onNavigate]);

  const seriesData = useMemo(() => {
    if (!overview) return [];
    return overview.series.map((b) => ({
      ...b,
      incomeLkr: Number((b.incomeCents / 100).toFixed(2)),
      expensesLkr: Number((b.expensesCents / 100).toFixed(2)),
      profitLkr: Number((b.profitCents / 100).toFixed(2)),
      shortLabel:
        overview.groupBy === 'day'
          ? b.period.slice(5)
          : overview.groupBy === 'week'
            ? b.period.slice(5)
            : b.period,
    }));
  }, [overview]);

  const incomeSpark = useMemo(() => seriesData.map((d) => d.incomeCents), [seriesData]);
  const expenseSpark = useMemo(() => seriesData.map((d) => d.expensesCents), [seriesData]);
  const profitSpark = useMemo(() => seriesData.map((d) => d.profitCents), [seriesData]);

  const hasAnySeriesActivity = useMemo(
    () => seriesData.some((d) => d.incomeCents !== 0 || d.expensesCents !== 0),
    [seriesData],
  );

  const funnelStages = useMemo(() => {
    if (!overview) return [];
    const { funnel } = overview;
    const base = Math.max(funnel.total, 1);
    return [
      {
        key: 'total',
        label: 'Imported / Total',
        count: funnel.total,
        pct: funnel.total > 0 ? 100 : 0,
        color: 'bg-foreground/75',
      },
      {
        key: 'confirmed',
        label: 'Confirmed',
        count: funnel.confirmed,
        pct: Math.round((funnel.confirmed / base) * 100),
        color: 'bg-blue-600 dark:bg-blue-500',
      },
      {
        key: 'dispatched',
        label: 'Dispatched',
        count: funnel.dispatched,
        pct: Math.round((funnel.dispatched / base) * 100),
        color: 'bg-emerald-600 dark:bg-emerald-500',
      },
      {
        key: 'returned',
        label: 'Returned',
        count: funnel.returned,
        pct: Math.round((funnel.returned / base) * 100),
        color: 'bg-amber-600 dark:bg-amber-500',
      },
    ];
  }, [overview]);

  const maxProductQty = useMemo(() => {
    if (!overview || overview.topProducts.length === 0) return 1;
    return Math.max(...overview.topProducts.map((p) => p.quantity), 1);
  }, [overview]);

  const totalExpenseCategoriesCents = useMemo(() => {
    if (!overview) return 0;
    return overview.expenseCategories.reduce((sum, c) => sum + Math.max(0, c.amountCents), 0);
  }, [overview]);

  const pieCategories = useMemo(() => {
    if (!overview) return [];
    return overview.expenseCategories
      .filter((c) => c.amountCents > 0)
      .map((c) => ({
        ...c,
        valueLkr: Number((c.amountCents / 100).toFixed(2)),
      }));
  }, [overview]);

  const isPeriodCompletelyEmpty =
    overview !== null &&
    overview.kpis.totalOrders.value === 0 &&
    overview.kpis.dispatchedOrders.value === 0 &&
    overview.kpis.incomeCents.value === 0 &&
    overview.kpis.expensesCents.value === 0;

  return (
    <div className="space-y-6">
      {/* 1. Date range selector */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Date range presets"
          >
            <Calendar className="mr-1 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {PRESET_OPTIONS.map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={preset === opt.id ? 'primary' : 'outline'}
                onClick={() => handlePresetClick(opt.id)}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {preset === 'custom' ? (
              <>
                <label className="flex items-center gap-1.5">
                  <span>From</span>
                  <Input
                    type="date"
                    aria-label="Custom from date"
                    value={dateFrom}
                    max={dateTo || todayColombo}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="h-8 w-36 text-xs tabular-nums"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span>To</span>
                  <Input
                    type="date"
                    aria-label="Custom to date"
                    value={dateTo}
                    min={dateFrom}
                    max={todayColombo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="h-8 w-36 text-xs tabular-nums"
                  />
                </label>
              </>
            ) : (
              <span className="tabular-nums">
                {dateFrom} to {dateTo} (Asia/Colombo)
              </span>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadOverview()}
              disabled={loading}
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAlertsOpen(true)}
              aria-label={`Needs attention (${attentionItems.length})`}
              className="relative"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Alerts</span>
              {attentionItems.length > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold tabular-nums text-brand-foreground">
                  {attentionItems.length}
                </span>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Quick Actions Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 shadow-soft">
        <span className="text-xs font-medium text-muted-foreground">
          Today ({todayColombo}) · Quick Actions
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => onNavigate('import')}>
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Import Orders
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate('all-orders')}>
            <Plus className="h-3.5 w-3.5" />
            Manage Orders
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate('pending')}>
            <Clock className="h-3.5 w-3.5 text-warning" />
            View Pending
          </Button>
          <Button size="sm" variant="outline" onClick={() => onNavigate('export')}>
            <Download className="h-3.5 w-3.5" />
            Export Confirmed
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-destructive-border bg-destructive-soft px-4 py-3 text-sm text-destructive"
        >
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void loadOverview()}>
            Retry
          </Button>
        </div>
      )}

      {loading && !overview && <DashboardSkeleton />}

      {overview && (
        <>
          {/* 2. KPI row 1 (Orders) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Total Orders"
              value={overview.kpis.totalOrders.value}
              rawValueForNew={overview.kpis.totalOrders.value}
              changePct={overview.kpis.totalOrders.changePct}
              previousLabel={`Prev: ${overview.kpis.totalOrders.previousValue}`}
              icon={Layers}
              onClick={() =>
                onQuickFilter
                  ? onQuickFilter({ status: 'ALL', priority: 'ALL' })
                  : onNavigate('all-orders')
              }
            />

            <StatCard
              label="Pending"
              value={overview.kpis.pendingOrders.value}
              rawValueForNew={overview.kpis.pendingOrders.value}
              changePct={overview.kpis.pendingOrders.changePct}
              invertGood
              previousLabel={`Prev: ${overview.kpis.pendingOrders.previousValue}`}
              icon={Clock}
              iconClassName="text-amber-600 dark:text-amber-400"
              onClick={() => onNavigate('pending')}
            />

            <StatCard
              label="Dispatched"
              value={overview.kpis.dispatchedOrders.value}
              rawValueForNew={overview.kpis.dispatchedOrders.value}
              changePct={overview.kpis.dispatchedOrders.changePct}
              previousLabel={`Prev: ${overview.kpis.dispatchedOrders.previousValue}`}
              icon={Truck}
              iconClassName="text-emerald-600 dark:text-emerald-400"
              onClick={() => onNavigate('dispatched')}
            />

            <StatCard
              label="Return Rate"
              value={`${overview.kpis.returnRatePct.value.toFixed(1)}%`}
              rawValueForNew={overview.kpis.returnRatePct.value}
              changePct={overview.kpis.returnRatePct.changePct}
              invertGood
              previousLabel={`Prev: ${overview.kpis.returnRatePct.previousValue.toFixed(1)}%`}
              icon={RotateCcw}
              iconClassName="text-orange-600 dark:text-orange-400"
              onClick={() => onNavigate('returned')}
            />
          </div>

          {/* 4. KPI row 2 (Money) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Income"
              value={centsToLkr(overview.kpis.incomeCents.value)}
              rawValueForNew={overview.kpis.incomeCents.value}
              changePct={overview.kpis.incomeCents.changePct}
              previousLabel={`Prev: ${centsToLkr(overview.kpis.incomeCents.previousValue)}`}
              icon={TrendingUp}
              iconClassName="text-emerald-600 dark:text-emerald-400"
              valueClassName="text-xl text-emerald-700 dark:text-emerald-400"
              sparkline={incomeSpark}
            />

            <StatCard
              label="Expenses"
              value={centsToLkr(overview.kpis.expensesCents.value)}
              rawValueForNew={overview.kpis.expensesCents.value}
              changePct={overview.kpis.expensesCents.changePct}
              invertGood
              previousLabel={`Prev: ${centsToLkr(overview.kpis.expensesCents.previousValue)}`}
              icon={TrendingDown}
              iconClassName="text-destructive"
              valueClassName="text-xl text-destructive"
              sparkline={expenseSpark}
            />

            <StatCard
              label="Net Profit"
              value={centsToLkr(overview.kpis.netProfitCents.value)}
              rawValueForNew={overview.kpis.netProfitCents.value}
              changePct={overview.kpis.netProfitCents.changePct}
              previousLabel={`Prev: ${centsToLkr(overview.kpis.netProfitCents.previousValue)}`}
              icon={Wallet}
              iconClassName="text-brand"
              valueClassName={cn(
                'text-xl',
                overview.kpis.netProfitCents.value >= 0
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-destructive',
              )}
              sparkline={profitSpark}
            />

            <StatCard
              label="Profit Margin"
              value={
                overview.kpis.profitMarginPct.value === null
                  ? '-'
                  : `${overview.kpis.profitMarginPct.value.toFixed(1)}%`
              }
              rawValueForNew={overview.kpis.profitMarginPct.value}
              changePct={overview.kpis.profitMarginPct.changePct}
              previousLabel={`Prev: ${
                overview.kpis.profitMarginPct.previousValue === null
                  ? '-'
                  : `${overview.kpis.profitMarginPct.previousValue.toFixed(1)}%`
              }`}
              icon={Percent}
            />
          </div>

          {isPeriodCompletelyEmpty && (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                  <p className="text-sm font-semibold text-foreground">No data for this period</p>
                  <p className="text-xs text-muted-foreground">
                    There are no orders or finance entries recorded between {dateFrom} and {dateTo}.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handlePresetClick('last_month')}
                  >
                    View Last Month
                  </Button>
                  <Button size="sm" onClick={() => onNavigate('all-orders')}>
                    Go to Orders
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* 5. Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* 5a. Income vs Expenses bars + Net profit line */}
            <Card className="flex h-full min-w-0 flex-col">
              <CardHeader className="py-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">
                    Income vs Expenses &amp; Net Profit
                  </h2>
                  <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">
                    {overview.groupBy}ly
                  </span>
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                {!hasAnySeriesActivity ? (
                  <EmptyState
                    icon={BarChart3}
                    title="No data for this period"
                    description="Record income or expenses in this date range to view the trend."
                    className="h-64 border-0 shadow-none"
                    actions={
                      <Button size="sm" variant="outline" onClick={() => onNavigate('income')}>
                        Record Income / Expenses
                      </Button>
                    }
                  />
                ) : (
                  <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                    <LazyIncomeExpenseChart data={seriesData} />
                  </Suspense>
                )}
              </CardContent>
            </Card>

            {/* 5b. Order status funnel */}
            <Card className="flex h-full min-w-0 flex-col">
              <CardHeader className="py-3.5">
                <h2 className="text-sm font-semibold text-foreground">Order Status Funnel</h2>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between space-y-4">
                {overview.funnel.total === 0 &&
                overview.funnel.dispatched === 0 &&
                overview.funnel.returned === 0 &&
                overview.funnel.cancelled === 0 ? (
                  <EmptyState
                    icon={Layers}
                    title="No data for this period"
                    description="Import or create orders to track your fulfillment funnel."
                    className="h-64 border-0 shadow-none"
                    actions={
                      <Button size="sm" variant="outline" onClick={() => onNavigate('all-orders')}>
                        Import or Add Orders
                      </Button>
                    }
                  />
                ) : (
                  <>
                    <div className="space-y-3.5">
                      {funnelStages.map((stage) => (
                        <div key={stage.key} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-foreground">{stage.label}</span>
                            <span className="font-semibold tabular-nums text-foreground">
                              {stage.count}{' '}
                              <span className="font-normal text-muted-foreground">
                                ({stage.pct}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn('h-full rounded-full transition-all', stage.color)}
                              style={{
                                width: `${Math.min(100, Math.max(stage.count > 0 ? 4 : 0, stage.pct))}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-muted/60 px-3.5 py-2.5 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Cancelled (separate)
                      </span>
                      <span className="font-semibold tabular-nums text-destructive">
                        {overview.funnel.cancelled}
                      </span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* 5c. Top 5 best-selling products */}
            <Card className="flex h-full min-w-0 flex-col">
              <CardHeader className="py-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">
                    Top 5 Best-Selling Products
                  </h2>
                  <Package className="h-4 w-4 text-muted-foreground" />
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                {overview.topProducts.length === 0 ? (
                  <EmptyState
                    icon={Package}
                    title="No data for this period"
                    description="Dispatch confirmed orders to see top-performing products."
                    className="h-56 border-0 shadow-none"
                    actions={
                      <Button size="sm" variant="outline" onClick={() => onNavigate('confirmed')}>
                        Dispatch Confirmed Orders
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-3.5">
                    {overview.topProducts.map((item, idx) => (
                      <div key={item.productName} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-foreground">
                            {idx + 1}. {item.productName}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-foreground">
                            {item.quantity} qty
                            {item.profitCents !== null && (
                              <span className="ml-2 font-normal text-emerald-700 dark:text-emerald-400">
                                ({centsToLkr(item.profitCents)} profit)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-brand"
                            style={{
                              width: `${Math.max(6, Math.round((item.quantity / maxProductQty) * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 5d. Expense categories donut */}
            <Card className="flex h-full min-w-0 flex-col">
              <CardHeader className="py-3.5">
                <h2 className="text-sm font-semibold text-foreground">Expense Categories</h2>
              </CardHeader>
              <CardContent className="flex-1">
                {overview.expenseCategories.length === 0 ? (
                  <EmptyState
                    icon={PieChartIcon}
                    title="No data for this period"
                    description="Add expense entries to break down spending by category."
                    className="h-56 border-0 shadow-none"
                    actions={
                      <Button size="sm" variant="outline" onClick={() => onNavigate('expenses')}>
                        Add Expense Entry
                      </Button>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                    <Suspense fallback={<Skeleton className="h-52 w-full" />}>
                      <LazyExpenseDonutChart data={pieCategories} colors={donutColors} />
                    </Suspense>
                    <div className="space-y-2 text-xs">
                      {overview.expenseCategories.map((cat, idx) => {
                        const pct =
                          totalExpenseCategoriesCents > 0
                            ? Math.round(
                                (Math.max(0, cat.amountCents) / totalExpenseCategoriesCents) * 100,
                              )
                            : 0;
                        return (
                          <div
                            key={cat.category}
                            className="flex items-center justify-between gap-2"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: donutColors[idx % donutColors.length],
                                }}
                              />
                              <span className="truncate text-foreground">{cat.category}</span>
                            </div>
                            <span className="shrink-0 font-medium tabular-nums text-foreground">
                              {centsToLkr(cat.amountCents)}{' '}
                              <span className="text-muted-foreground">({pct}%)</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <Dialog
        open={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        variant="drawer"
        title="Needs attention"
        description="Live operational and financial alerts"
      >
        {attentionItems.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              All good — no urgent orders, low-stock items, or financial alerts right now.
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {attentionItems.map((item) => {
              const ToneIcon =
                item.tone === 'danger'
                  ? AlertCircle
                  : item.tone === 'info'
                    ? Clock
                    : AlertTriangle;
              const toneCls =
                item.tone === 'danger'
                  ? 'border-destructive-border bg-destructive-soft/70 hover:bg-destructive-soft text-foreground'
                  : item.tone === 'info'
                    ? 'border-blue-200 bg-blue-50/70 hover:bg-blue-50 text-foreground dark:border-blue-800/60 dark:bg-blue-950/40 dark:hover:bg-blue-950/60'
                    : 'border-amber-200 bg-amber-50/70 hover:bg-amber-50 text-foreground dark:border-amber-800/60 dark:bg-amber-950/40 dark:hover:bg-amber-950/60';
              const iconCls =
                item.tone === 'danger'
                  ? 'text-destructive'
                  : item.tone === 'info'
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-amber-600 dark:text-amber-400';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setAlertsOpen(false);
                    item.onClick();
                  }}
                  className={cn(
                    'group flex w-full items-start justify-between gap-2.5 rounded-lg border p-3.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    toneCls,
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <ToneIcon className={cn('mt-0.5 h-4 w-4 shrink-0', iconCls)} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">{item.title}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{item.detail}</p>
                    </div>
                  </div>
                  <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5" />
                </button>
              );
            })}
          </div>
        )}
      </Dialog>
    </div>
  );
}
