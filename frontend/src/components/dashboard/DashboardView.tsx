import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Layers,
  Package,
  RotateCcw,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  DashboardStats,
  DesktopRuntimeConfig,
  OrderPriority,
  OrderRecord,
  OrderStatus,
} from '@toms/shared';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badges';
import { Button } from '@/components/ui/Button';
import { fetchFinanceReportSummaryApi } from '@/services/apiClient';
import { getColomboPresetRange, getColomboTodayDate } from '@/utils/colomboDates';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';
import { NavSectionId } from '@/components/layout/Sidebar';

interface DashboardFinanceCards {
  todayProfitCents: number;
  monthProfitCents: number;
  stockValueCents: number;
}

interface DashboardViewProps {
  stats: DashboardStats;
  orders: OrderRecord[];
  runtimeConfig?: DesktopRuntimeConfig | null;
  dbConnected?: boolean;
  onNavigate: (section: NavSectionId) => void;
  onQuickFilter: (opts: { status?: OrderStatus | 'ALL'; priority?: OrderPriority | 'ALL' }) => void;
  onSelectOrder: (order: OrderRecord) => void;
}

export function DashboardView({
  stats,
  orders,
  runtimeConfig,
  dbConnected = false,
  onNavigate,
  onQuickFilter,
  onSelectOrder,
}: DashboardViewProps) {
  const [financeCards, setFinanceCards] = useState<DashboardFinanceCards | null>(null);

  useEffect(() => {
    if (!runtimeConfig || !dbConnected) return;
    let cancelled = false;
    const today = getColomboTodayDate();
    const monthRange = getColomboPresetRange('this_month');

    fetchFinanceReportSummaryApi(runtimeConfig, {
      dateFrom: monthRange.dateFrom,
      dateTo: monthRange.dateTo,
      groupBy: 'day',
    })
      .then((summary) => {
        if (cancelled) return;
        const todayBucket = summary.timeSeries.find((b) => b.period === today);
        setFinanceCards({
          todayProfitCents: todayBucket?.profitCents ?? 0,
          monthProfitCents: summary.totals.profitCents,
          stockValueCents: summary.currentStockValueCents,
        });
      })
      .catch(() => {
        // Non-blocking: dashboard order cards still render if finance summary is unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [dbConnected, runtimeConfig]);
  const statCards = [
    {
      label: 'Total Orders',
      value: stats.totalOrders,
      icon: Layers,
      accent: 'text-slate-700 bg-slate-100',
      onClick: () => onQuickFilter({ status: 'ALL', priority: 'ALL' }),
    },
    {
      label: 'Pending Orders',
      value: stats.pendingOrders,
      icon: Clock,
      accent: 'text-amber-700 bg-amber-100',
      onClick: () => onNavigate('pending'),
    },
    {
      label: 'Confirmed Orders',
      value: stats.confirmedOrders,
      icon: CheckCircle2,
      accent: 'text-emerald-700 bg-emerald-100',
      onClick: () => onNavigate('confirmed'),
    },
    {
      label: 'Cancelled Orders',
      value: stats.cancelledOrders,
      icon: XCircle,
      accent: 'text-rose-700 bg-rose-100',
      onClick: () => onNavigate('cancelled'),
    },
    {
      label: 'Returned Orders',
      value: stats.returnedOrders,
      icon: RotateCcw,
      accent: 'text-orange-700 bg-orange-100',
      onClick: () => onNavigate('returned'),
    },
  ];

  const priorityQueue = orders
    .filter((o) => o.status === 'PENDING' || o.status === 'CONTACTING_CUSTOMER')
    .slice(0, 5);

  const districtSummary = Object.entries(
    orders.reduce<Record<string, number>>((acc, order) => {
      acc[order.district] = (acc[order.district] ?? 0) + 1;
      return acc;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring rounded-xl"
            >
              <Card className="h-full hover:border-primary-border">
                <CardContent className="flex items-center justify-between p-5">
                  <div>
                    <p className="text-xs font-medium text-slate-500">{card.label}</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">{card.value}</p>
                  </div>
                  <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${card.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          {
            label: "Today's Profit",
            value: financeCards ? formatCurrencyLKR(financeCards.todayProfitCents / 100) : '—',
            icon: TrendingUp,
            accent:
              financeCards && financeCards.todayProfitCents < 0
                ? 'text-rose-700 bg-rose-100'
                : 'text-emerald-700 bg-emerald-100',
          },
          {
            label: "This Month's Profit",
            value: financeCards ? formatCurrencyLKR(financeCards.monthProfitCents / 100) : '—',
            icon: Wallet,
            accent:
              financeCards && financeCards.monthProfitCents < 0
                ? 'text-rose-700 bg-rose-100'
                : 'text-primary bg-primary-soft',
          },
          {
            label: 'Stock Value',
            value: financeCards ? formatCurrencyLKR(financeCards.stockValueCents / 100) : '—',
            icon: Package,
            accent: 'text-slate-700 bg-slate-100',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring rounded-xl"
            >
              <Card className="h-full hover:border-primary-border">
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500">{card.label}</p>
                    <p className="mt-1 text-lg font-bold text-slate-900">{card.value}</p>
                  </div>
                  <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${card.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Action Queue (Pending &amp; Contacting)</h2>
              <p className="text-xs text-slate-500">
                Customers waiting for manual call confirmation
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => onNavigate('pending')}>
              View All Pending
            </Button>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0">
            {priorityQueue.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">
                No pending or contacting orders right now.
              </p>
            ) : (
              priorityQueue.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {order.orderId}
                      </span>
                      <StatusBadge status={order.status} />
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900">
                      {order.customerName} • <span className="font-mono">{order.phoneNumber}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {order.district}, {order.city} — {order.product} (×{order.quantity}) •{' '}
                      {formatCurrencyLKR(order.orderAmount)}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onSelectOrder(order)}>
                    Open &amp; Call
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold text-slate-900">Orders by District</h2>
            <p className="text-xs text-slate-500">Distribution across Sri Lankan districts</p>
          </CardHeader>
          <CardContent className="space-y-3">
            {districtSummary.map(([district, count]) => {
              const pct = stats.totalOrders > 0 ? Math.round((count / stats.totalOrders) * 100) : 0;
              return (
                <div key={district} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{district}</span>
                    <span className="text-slate-500">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}

            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
              Latest order activity:{' '}
              {orders[0] ? formatDateTime(orders[0].updatedDate) : '—'}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
