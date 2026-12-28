import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DashboardOverviewResponse, DesktopRuntimeConfig } from '@privateprofit/shared';
import { DashboardView } from '@/components/dashboard/DashboardView';
import * as apiClient from '@/services/apiClient';

const mockRuntime: DesktopRuntimeConfig = {
  backendUrl: 'http://127.0.0.1:43110',
  apiToken: 'test-token',
  platform: 'win32',
  appVersion: '0.1.0',
  isPackaged: false,
};

function makeOverview(overrides?: Partial<DashboardOverviewResponse>): DashboardOverviewResponse {
  return {
    from: '2026-12-01',
    to: '2026-12-20',
    previousFrom: '2026-11-11',
    previousTo: '2026-11-30',
    groupBy: 'day',
    kpis: {
      totalOrders: { value: 12, previousValue: 10, changePct: 20 },
      pendingOrders: { value: 3, previousValue: 4, changePct: -25 },
      dispatchedOrders: { value: 8, previousValue: 5, changePct: 60 },
      returnRatePct: { value: 25, previousValue: 10, changePct: 150 },
      incomeCents: { value: 450000, previousValue: 300000, changePct: 50 },
      expensesCents: { value: 200000, previousValue: 150000, changePct: 33.3 },
      netProfitCents: { value: 250000, previousValue: 150000, changePct: 66.7 },
      profitMarginPct: { value: 55.6, previousValue: 50, changePct: 11.2 },
    },
    attention: {
      pendingConfirmationCount: 3,
      awaitingDispatchCount: 2,
      lowStockThreshold: 5,
      lowStockCount: 2,
      lowStockProducts: [
        { id: 'p1', name: 'Glow Serum', stockQuantity: 1 },
        { id: 'p2', name: 'Hair Oil', stockQuantity: 4 },
      ],
      expensesExceedIncome: false,
      returnRatePct: 25,
      highReturnRate: true,
    },
    series: [
      {
        period: '2026-12-19',
        label: '2026-12-19',
        incomeCents: 200000,
        expensesCents: 100000,
        profitCents: 100000,
      },
      {
        period: '2026-12-20',
        label: '2026-12-20',
        incomeCents: 250000,
        expensesCents: 100000,
        profitCents: 150000,
      },
    ],
    funnel: {
      total: 12,
      confirmed: 9,
      dispatched: 8,
      returned: 2,
      cancelled: 1,
    },
    topProducts: [
      { productName: 'Glow Serum', quantity: 6, revenueCents: 300000, profitCents: 180000 },
    ],
    expenseCategories: [
      { category: 'Product Cost', amountCents: 150000 },
      { category: 'Packaging', amountCents: 50000 },
    ],
    ...overrides,
  };
}

describe('DashboardView', () => {
  beforeAll(() => {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders KPIs, Needs attention items, funnel, top products, and navigates on click', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const spy = vi
      .spyOn(apiClient, 'fetchDashboardOverviewApi')
      .mockResolvedValue(makeOverview());

    render(
      <DashboardView
        runtimeConfig={mockRuntime}
        dbConnected
        onNavigate={onNavigate}
      />,
    );

    expect(await screen.findByText('55.6%')).toBeInTheDocument();
    expect(screen.getByText('1. Glow Serum')).toBeInTheDocument();

    // Open Needs attention right-side drawer
    await user.click(screen.getByRole('button', { name: /needs attention \(4\)/i }));
    const drawer = screen.getByRole('dialog', { name: 'Needs attention' });
    expect(within(drawer).getByText('3 orders waiting to be confirmed')).toBeInTheDocument();
    expect(within(drawer).getByText('2 confirmed orders waiting to be dispatched')).toBeInTheDocument();
    expect(within(drawer).getByText('2 low-stock products (<= 5)')).toBeInTheDocument();
    expect(within(drawer).getByText('Return rate is 25.0% (above 20%)')).toBeInTheDocument();

    await user.click(within(drawer).getByText('2 low-stock products (<= 5)'));
    expect(onNavigate).toHaveBeenCalledWith('products');
    expect(screen.queryByRole('dialog', { name: 'Needs attention' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledTimes(2);
    });
  }, 15000);

  it('shows All good state in drawer, "-" profit margin on zero income, and empty period state', async () => {
    vi.spyOn(apiClient, 'fetchDashboardOverviewApi').mockResolvedValue(
      makeOverview({
        kpis: {
          totalOrders: { value: 0, previousValue: 0, changePct: null },
          pendingOrders: { value: 0, previousValue: 0, changePct: null },
          dispatchedOrders: { value: 0, previousValue: 0, changePct: null },
          returnRatePct: { value: 0, previousValue: 0, changePct: null },
          incomeCents: { value: 0, previousValue: 0, changePct: null },
          expensesCents: { value: 0, previousValue: 0, changePct: null },
          netProfitCents: { value: 0, previousValue: 0, changePct: null },
          profitMarginPct: { value: null, previousValue: null, changePct: null },
        },
        attention: {
          pendingConfirmationCount: 0,
          awaitingDispatchCount: 0,
          lowStockThreshold: 5,
          lowStockCount: 0,
          lowStockProducts: [],
          expensesExceedIncome: false,
          returnRatePct: 0,
          highReturnRate: false,
        },
        series: [],
        funnel: { total: 0, confirmed: 0, dispatched: 0, returned: 0, cancelled: 0 },
        topProducts: [],
        expenseCategories: [],
      }),
    );

    const user = userEvent.setup();
    render(
      <DashboardView
        runtimeConfig={mockRuntime}
        dbConnected
        onNavigate={vi.fn()}
      />,
    );

    expect((await screen.findAllByText('No data for this period')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('-').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /needs attention \(0\)/i }));
    expect(screen.getByText(/All good/i)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Needs attention' })).not.toBeInTheDocument();
  });

  it('formats money in rupees (cents / 100): 125000 cents renders as Rs. 1,250.00', async () => {
    vi.spyOn(apiClient, 'fetchDashboardOverviewApi').mockResolvedValue(
      makeOverview({
        kpis: {
          totalOrders: { value: 1, previousValue: 0, changePct: null },
          pendingOrders: { value: 0, previousValue: 0, changePct: null },
          dispatchedOrders: { value: 1, previousValue: 0, changePct: null },
          returnRatePct: { value: 0, previousValue: 0, changePct: null },
          incomeCents: { value: 125000, previousValue: 0, changePct: null },
          expensesCents: { value: 30000, previousValue: 0, changePct: null },
          netProfitCents: { value: 95000, previousValue: 0, changePct: null },
          profitMarginPct: { value: 76, previousValue: null, changePct: null },
        },
        topProducts: [
          { productName: 'Cream', quantity: 1, revenueCents: 95000, profitCents: 65000 },
        ],
        expenseCategories: [{ category: 'Courier', amountCents: 30000 }],
      }),
    );

    render(
      <DashboardView
        runtimeConfig={mockRuntime}
        dbConnected
        onNavigate={vi.fn()}
      />,
    );

    expect(await screen.findByText('Rs. 1,250.00')).toBeInTheDocument();
    expect(screen.queryByText(/125,000\.00/)).not.toBeInTheDocument();
  });
});
