import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  Clock,
  Layers,
  Package,
  Percent,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DashboardDatePreset,
  DashboardOverviewResponse,
  DashboardStats,
  DesktopRuntimeConfig,
  OrderPriority,
  OrderRecord,
  OrderStatus,
  RETURN_RATE_ALERT_THRESHOLD_PCT,
} from '@toms/shared';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/FormControls';
import { fetchDashboardOverviewApi } from '@/services/apiClient';
import { getColomboPresetRange, getColomboTodayDate } from '@/utils/colomboDates';
import { formatCurrencyLKR } from '@/utils/formatters';
import { NavSectionId } from '@/components/layout/Sidebar';

interface DashboardViewProps {
  stats?: DashboardStats;
  orders?: OrderRecord[];
  runtimeConfig?: DesktopRuntimeConfig | null;
  dbConnected?: boolean;
  onNavigate: (section: NavSectionId) => void;
  onQuickFilter?: (opts: { status?: OrderStatus | 'ALL'; priority?: OrderPriority | 'ALL' }) => void;
  onSelectOrder?: (order: OrderRecord) => void;
}

const BRAND_COLOR = '#A63A5A';
const INCOME_COLOR = '#10B981';
const EXPENSE_COLOR = '#EF4444';
const DONUT_COLORS = [
  '#A63A5A',
  '#EF4444',
  '#F59E0B',
  '#3B82F6',
  '#8B5CF6',
  '#14B8A6',
  '#EC4899',
  '#64748B',
];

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

function formatCompactLkr(cents: number): string {
  const rupees = cents / 100;
  if (Math.abs(rupees) >= 1_000_000) return `Rs. ${(rupees / 1_000_000).toFixed(1)}M`;
  if (Math.abs(rupees) >= 1_000) return `Rs. ${(rupees / 1_000).toFixed(0)}k`;
  return `Rs. ${rupees.toFixed(0)}`;
}

interface ChangeBadgeProps {
  value: number | null;
  changePct: number | null;
  invertGood?: boolean;
}

function ChangeBadge({ value, changePct, invertGood = false }: ChangeBadgeProps) {
  if (changePct === null) {
    if (value !== null && value > 0) {
      return (
        <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
          new
        </span>
      );
    }
    return <span className="text-xs text-slate-400">-</span>;
  }

  if (changePct === 0) {
    return <span className="text-xs font-medium text-slate-500">0%</span>;
  }

  const isUp = changePct > 0;
  const isGood = invertGood ? !isUp : isUp;
  const colorClass = isGood ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50';
  const Arrow = isUp ? ArrowUpRight : ArrowDownRight;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${colorClass}`}
    >
      <Arrow className="h-3 w-3" />
      {Math.abs(changePct).toFixed(1)}%
    </span>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" data-testid="dashboard-skeleton">
      <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-72 animate-pulse rounded-xl border border-slate-200 bg-slate-100" />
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
  const initialRange = useMemo(() => getColomboPresetRange('this_month'), []);
  const [preset, setPreset] = useState<DashboardDatePreset>('this_month');
  const [dateFrom, setDateFrom] = useState<string>(initialRange.dateFrom);
  const [dateTo, setDateTo] = useState<string>(initialRange.dateTo);
  const [overview, setOverview] = useState<DashboardOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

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
      tone: 'amber' | 'rose' | 'blue';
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
        tone: 'blue',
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
        tone: 'rose',
        onClick: () => onNavigate('expenses'),
      });
    }
    if (attention.highReturnRate) {
      items.push({
        id: 'high-return-rate',
        title: `Return rate is ${attention.returnRatePct.toFixed(1)}% (above ${RETURN_RATE_ALERT_THRESHOLD_PCT}%)`,
        detail: 'Review returned orders in this range',
        tone: 'rose',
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

  const hasAnySeriesActivity = useMemo(
    () => seriesData.some((d) => d.incomeCents !== 0 || d.expensesCents !== 0),
    [seriesData],
  );

  const funnelStages = useMemo(() => {
    if (!overview) return [];
    const { funnel } = overview;
    const base = Math.max(funnel.total, 1);
    return [
      { key: 'total', label: 'Imported / Total', count: funnel.total, pct: funnel.total > 0 ? 100 : 0, color: 'bg-slate-700' },
      { key: 'confirmed', label: 'Confirmed', count: funnel.confirmed, pct: Math.round((funnel.confirmed / base) * 100), color: 'bg-blue-600' },
      { key: 'dispatched', label: 'Dispatched', count: funnel.dispatched, pct: Math.round((funnel.dispatched / base) * 100), color: 'bg-emerald-600' },
      { key: 'returned', label: 'Returned', count: funnel.returned, pct: Math.round((funnel.returned / base) * 100), color: 'bg-amber-600' },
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
    <div className="space-y-6 overflow-x-hidden">
      {/* 1. Date range selector */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range presets">
            <Calendar className="mr-1 h-4 w-4 text-slate-500" />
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

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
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
                    className="h-8 w-36 text-xs"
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
                    className="h-8 w-36 text-xs"
                  />
                </label>
              </>
            ) : (
              <span>
                {dateFrom} to {dateTo} (Asia/Colombo)
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void loadOverview()}>
            Retry
          </Button>
        </div>
      )}

      {loading && !overview && <DashboardSkeleton />}

      {overview && (
        <>
          {/* 2. Needs attention panel (always current, not range-based except 2 range alerts) */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Needs attention</h2>
                <span className="text-xs text-slate-500">Live operational alerts</span>
              </div>
            </CardHeader>
            <CardContent>
              {attentionItems.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>All good — no urgent orders, low-stock items, or financial alerts right now.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {attentionItems.map((item) => {
                    const toneCls =
                      item.tone === 'rose'
                        ? 'border-rose-200 bg-rose-50/70 hover:border-rose-300 text-rose-900'
                        : item.tone === 'blue'
                          ? 'border-blue-200 bg-blue-50/70 hover:border-blue-300 text-blue-900'
                          : 'border-amber-200 bg-amber-50/70 hover:border-amber-300 text-amber-900';
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={item.onClick}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring ${toneCls}`}
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold">{item.title}</p>
                          <p className="mt-0.5 truncate text-[11px] opacity-85">{item.detail}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* 3. KPI row 1 (Orders) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() =>
                onQuickFilter
                  ? onQuickFilter({ status: 'ALL', priority: 'ALL' })
                  : onNavigate('all-orders')
              }
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring rounded-xl"
            >
              <Card className="h-full hover:border-primary-border">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Total Orders</span>
                    <Layers className="h-4 w-4 text-slate-500" />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {overview.kpis.totalOrders.value}
                    </span>
                    <ChangeBadge
                      value={overview.kpis.totalOrders.value}
                      changePct={overview.kpis.totalOrders.changePct}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Prev: {overview.kpis.totalOrders.previousValue}
                  </p>
                </CardContent>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('pending')}
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring rounded-xl"
            >
              <Card className="h-full hover:border-primary-border">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Pending</span>
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {overview.kpis.pendingOrders.value}
                    </span>
                    <ChangeBadge
                      value={overview.kpis.pendingOrders.value}
                      changePct={overview.kpis.pendingOrders.changePct}
                      invertGood
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Prev: {overview.kpis.pendingOrders.previousValue}
                  </p>
                </CardContent>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('dispatched')}
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring rounded-xl"
            >
              <Card className="h-full hover:border-primary-border">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Dispatched</span>
                    <Truck className="h-4 w-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {overview.kpis.dispatchedOrders.value}
                    </span>
                    <ChangeBadge
                      value={overview.kpis.dispatchedOrders.value}
                      changePct={overview.kpis.dispatchedOrders.changePct}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Prev: {overview.kpis.dispatchedOrders.previousValue}
                  </p>
                </CardContent>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('returned')}
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring rounded-xl"
            >
              <Card className="h-full hover:border-primary-border">
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">Return Rate</span>
                    <RotateCcw className="h-4 w-4 text-orange-600" />
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold text-slate-900">
                      {overview.kpis.returnRatePct.value.toFixed(1)}%
                    </span>
                    <ChangeBadge
                      value={overview.kpis.returnRatePct.value}
                      changePct={overview.kpis.returnRatePct.changePct}
                      invertGood
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Prev: {overview.kpis.returnRatePct.previousValue.toFixed(1)}%
                  </p>
                </CardContent>
              </Card>
            </button>
          </div>

          {/* 4. KPI row 2 (Money) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Income</span>
                  <TrendingUp className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="text-xl font-bold text-emerald-700">
                    {centsToLkr(overview.kpis.incomeCents.value)}
                  </span>
                  <ChangeBadge
                    value={overview.kpis.incomeCents.value}
                    changePct={overview.kpis.incomeCents.changePct}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Prev: {centsToLkr(overview.kpis.incomeCents.previousValue)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Expenses</span>
                  <TrendingDown className="h-4 w-4 text-rose-600" />
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="text-xl font-bold text-rose-700">
                    {centsToLkr(overview.kpis.expensesCents.value)}
                  </span>
                  <ChangeBadge
                    value={overview.kpis.expensesCents.value}
                    changePct={overview.kpis.expensesCents.changePct}
                    invertGood
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Prev: {centsToLkr(overview.kpis.expensesCents.previousValue)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Net Profit</span>
                  <Wallet className="h-4 w-4 text-primary" />
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span
                    className={`text-xl font-bold ${
                      overview.kpis.netProfitCents.value >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {centsToLkr(overview.kpis.netProfitCents.value)}
                  </span>
                  <ChangeBadge
                    value={overview.kpis.netProfitCents.value}
                    changePct={overview.kpis.netProfitCents.changePct}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Prev: {centsToLkr(overview.kpis.netProfitCents.previousValue)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Profit Margin</span>
                  <Percent className="h-4 w-4 text-slate-500" />
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold text-slate-900">
                    {overview.kpis.profitMarginPct.value === null
                      ? '-'
                      : `${overview.kpis.profitMarginPct.value.toFixed(1)}%`}
                  </span>
                  <ChangeBadge
                    value={overview.kpis.profitMarginPct.value}
                    changePct={overview.kpis.profitMarginPct.changePct}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Prev:{' '}
                  {overview.kpis.profitMarginPct.previousValue === null
                    ? '-'
                    : `${overview.kpis.profitMarginPct.previousValue.toFixed(1)}%`}
                </p>
              </CardContent>
            </Card>
          </div>

          {isPeriodCompletelyEmpty && (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                  <p className="text-sm font-semibold text-slate-900">No data for this period</p>
                  <p className="text-xs text-slate-500">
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
            <Card className="min-w-0">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Income vs Expenses &amp; Net Profit
                  </h2>
                  <span className="text-xs capitalize text-slate-500">{overview.groupBy}ly</span>
                </div>
              </CardHeader>
              <CardContent>
                {!hasAnySeriesActivity ? (
                  <div className="flex h-64 flex-col items-center justify-center gap-2 text-center">
                    <p className="text-sm font-medium text-slate-600">No data for this period</p>
                    <Button size="sm" variant="outline" onClick={() => onNavigate('income')}>
                      Record Income / Expenses
                    </Button>
                  </div>
                ) : (
                  <div className="h-64 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={seriesData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="shortLabel" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickFormatter={(val: number) => formatCompactLkr(Math.round(val * 100))}
                          width={64}
                        />
                        <Tooltip
                          formatter={(value, name) => [
                            formatCurrencyLKR(Number(value ?? 0)),
                            String(name ?? ''),
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="incomeLkr" name="Income" fill={INCOME_COLOR} radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expensesLkr" name="Expenses" fill={EXPENSE_COLOR} radius={[4, 4, 0, 0]} />
                        <Line
                          type="monotone"
                          dataKey="profitLkr"
                          name="Net Profit"
                          stroke={BRAND_COLOR}
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 5b. Order status funnel */}
            <Card className="min-w-0">
              <CardHeader className="pb-2">
                <h2 className="text-sm font-semibold text-slate-900">Order Status Funnel</h2>
              </CardHeader>
              <CardContent className="space-y-4">
                {overview.funnel.total === 0 &&
                overview.funnel.dispatched === 0 &&
                overview.funnel.returned === 0 &&
                overview.funnel.cancelled === 0 ? (
                  <div className="flex h-56 flex-col items-center justify-center gap-2 text-center">
                    <p className="text-sm font-medium text-slate-600">No data for this period</p>
                    <Button size="sm" variant="outline" onClick={() => onNavigate('all-orders')}>
                      Import or Add Orders
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-3">
                      {funnelStages.map((stage) => (
                        <div key={stage.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700">{stage.label}</span>
                            <span className="font-semibold text-slate-900">
                              {stage.count}{' '}
                              <span className="font-normal text-slate-400">({stage.pct}%)</span>
                            </span>
                          </div>
                          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${stage.color}`}
                              style={{ width: `${Math.min(100, Math.max(stage.count > 0 ? 4 : 0, stage.pct))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                      <span className="font-medium text-slate-600">Cancelled (separate)</span>
                      <span className="font-semibold text-rose-700">{overview.funnel.cancelled}</span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            {/* 5c. Top 5 best-selling products */}
            <Card className="min-w-0">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Top 5 Best-Selling Products</h2>
                  <Package className="h-4 w-4 text-slate-400" />
                </div>
              </CardHeader>
              <CardContent>
                {overview.topProducts.length === 0 ? (
                  <div className="flex h-56 flex-col items-center justify-center gap-2 text-center">
                    <p className="text-sm font-medium text-slate-600">No data for this period</p>
                    <Button size="sm" variant="outline" onClick={() => onNavigate('confirmed')}>
                      Dispatch Confirmed Orders
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {overview.topProducts.map((item, idx) => (
                      <div key={item.productName} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-slate-800">
                            {idx + 1}. {item.productName}
                          </span>
                          <span className="shrink-0 font-semibold text-slate-900">
                            {item.quantity} qty
                            {item.profitCents !== null && (
                              <span className="ml-2 font-normal text-emerald-700">
                                ({centsToLkr(item.profitCents)} profit)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(6, Math.round((item.quantity / maxProductQty) * 100))}%`,
                              backgroundColor: BRAND_COLOR,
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
            <Card className="min-w-0">
              <CardHeader className="pb-2">
                <h2 className="text-sm font-semibold text-slate-900">Expense Categories</h2>
              </CardHeader>
              <CardContent>
                {overview.expenseCategories.length === 0 ? (
                  <div className="flex h-56 flex-col items-center justify-center gap-2 text-center">
                    <p className="text-sm font-medium text-slate-600">No data for this period</p>
                    <Button size="sm" variant="outline" onClick={() => onNavigate('expenses')}>
                      Add Expense Entry
                    </Button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                    <div className="h-52 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieCategories}
                            dataKey="valueLkr"
                            nameKey="category"
                            innerRadius={48}
                            outerRadius={78}
                            paddingAngle={2}
                          >
                            {pieCategories.map((entry, idx) => (
                              <Cell
                                key={entry.category}
                                fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value) => formatCurrencyLKR(Number(value ?? 0))}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-2 text-xs">
                      {overview.expenseCategories.map((cat, idx) => {
                        const pct =
                          totalExpenseCategoriesCents > 0
                            ? Math.round((Math.max(0, cat.amountCents) / totalExpenseCategoriesCents) * 100)
                            : 0;
                        return (
                          <div key={cat.category} className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length],
                                }}
                              />
                              <span className="truncate text-slate-700">{cat.category}</span>
                            </div>
                            <span className="shrink-0 font-medium text-slate-900">
                              {centsToLkr(cat.amountCents)}{' '}
                              <span className="text-slate-400">({pct}%)</span>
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
    </div>
  );
}
