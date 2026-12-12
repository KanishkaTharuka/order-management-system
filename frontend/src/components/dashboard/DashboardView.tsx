import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileUp,
  Layers,
  PhoneCall,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { DashboardStats, OrderPriority, OrderRecord, OrderStatus } from '@toms/shared';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { PriorityBadge, StatusBadge } from '@/components/ui/Badges';
import { Button } from '@/components/ui/Button';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';
import { NavSectionId } from '@/components/layout/Sidebar';

interface DashboardViewProps {
  stats: DashboardStats;
  orders: OrderRecord[];
  onNavigate: (section: NavSectionId) => void;
  onQuickFilter: (opts: { status?: OrderStatus | 'ALL'; priority?: OrderPriority | 'ALL' }) => void;
  onSelectOrder: (order: OrderRecord) => void;
}

export function DashboardView({
  stats,
  orders,
  onNavigate,
  onQuickFilter,
  onSelectOrder,
}: DashboardViewProps) {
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
      label: 'Contacting Customer',
      value: stats.contactingOrders,
      icon: PhoneCall,
      accent: 'text-blue-700 bg-blue-100',
      onClick: () => onNavigate('contacting'),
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
      label: 'High-Priority Orders',
      value: stats.highPriorityOrders,
      icon: AlertTriangle,
      accent: 'text-red-700 bg-red-100',
      onClick: () => onQuickFilter({ status: 'ALL', priority: 'HIGH' }),
    },
    {
      label: 'Recently Imported (48h)',
      value: stats.recentImportsCount,
      icon: FileUp,
      accent: 'text-indigo-700 bg-indigo-100',
      onClick: () => onNavigate('import-history'),
    },
    {
      label: 'Recently Updated (48h)',
      value: stats.recentUpdatesCount,
      icon: RefreshCw,
      accent: 'text-cyan-700 bg-cyan-100',
      onClick: () => onQuickFilter({ status: 'ALL', priority: 'ALL' }),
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-xl"
            >
              <Card className="h-full hover:border-blue-300">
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
                      <PriorityBadge priority={order.priority} />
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
                      className="h-full rounded-full bg-blue-600"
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
