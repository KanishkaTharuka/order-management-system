import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopRuntimeConfig, FinanceReportSummary } from '@toms/shared';
import { DashboardView } from '@/components/dashboard/DashboardView';
import { ReportsView } from '@/components/finance/ReportsView';
import * as apiClient from '@/services/apiClient';
import { getColomboTodayDate } from '@/utils/colomboDates';

const runtimeConfig: DesktopRuntimeConfig = {
  backendUrl: 'http://127.0.0.1:43110',
  apiToken: 'test-token',
  platform: 'win32',
  appVersion: '0.1.0',
  isPackaged: false,
};

function makeSummary(overrides: Partial<FinanceReportSummary> = {}): FinanceReportSummary {
  const today = getColomboTodayDate();
  return {
    dateFrom: `${today.slice(0, 7)}-01`,
    dateTo: today,
    groupBy: 'day',
    totals: {
      incomeCents: 125000,
      expensesCents: 69500,
      profitCents: 55500,
    },
    incomeByCategory: [
      { category: 'Order Sales', amountCents: 95000 },
      { category: 'Courier', amountCents: 30000 },
    ],
    expensesByCategory: [
      { category: 'Product Cost', amountCents: 37500 },
      { category: 'Courier', amountCents: 30000 },
      { category: 'Packaging', amountCents: 2000 },
    ],
    counts: {
      dispatchedOrders: 1,
      returnedOrders: 0,
      returnedResellableOrders: 0,
      returnedDamagedOrders: 0,
    },
    returnLoss: {
      damagedProductCostCents: 0,
      returnCourierCents: 0,
      totalCents: 0,
    },
    highlights: {
      adsTotalCents: 15000,
      packagingTotalCents: 2000,
      productCostTotalCents: 37500,
    },
    stockPurchases: {
      totalCents: 250000,
      unpaidTotalCents: 100000,
    },
    currentStockValueCents: 475000,
    timeSeries: [
      {
        period: today,
        label: today,
        incomeCents: 125000,
        expensesCents: 69500,
        profitCents: 55500,
      },
    ],
    ...overrides,
  };
}

describe('Step 6: ReportsView and Dashboard finance cards', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads default This month report, switches presets & groupBy, and exports CSV', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(apiClient, 'fetchFinanceReportSummaryApi')
      .mockResolvedValue(makeSummary());

    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:mock-csv');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });

    render(<ReportsView runtimeConfig={runtimeConfig} atlasConnected={true} />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    expect((await screen.findAllByText('Rs. 1,250.00')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Rs. 695.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Rs. 555.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Rs. 4,750.00')).toBeInTheDocument();
    expect(screen.getByText('Order Sales')).toBeInTheDocument();
    expect(screen.getByText('Product Cost')).toBeInTheDocument();
    expect(screen.getByLabelText('Profit bar chart')).toBeInTheDocument();

    // Switch to Weekly grouping
    await user.click(screen.getByRole('button', { name: 'Weekly' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenLastCalledWith(
        runtimeConfig,
        expect.objectContaining({ groupBy: 'week' }),
      );
    });

    // Switch preset to Yesterday
    await user.click(screen.getByRole('button', { name: 'Yesterday' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    // Export CSV
    await user.click(screen.getByRole('button', { name: /Export CSV/i }));
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-csv');
  });

  it('shows error state when report fetch fails', async () => {
    vi.spyOn(apiClient, 'fetchFinanceReportSummaryApi').mockRejectedValue(
      new Error('Report query failed'),
    );

    render(<ReportsView runtimeConfig={runtimeConfig} atlasConnected={true} />);

    expect(await screen.findByText('Report query failed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('renders Today profit, This Month profit, and Stock Value cards on DashboardView', async () => {
    const today = getColomboTodayDate();
    vi.spyOn(apiClient, 'fetchFinanceReportSummaryApi').mockResolvedValue(
      makeSummary({
        totals: { incomeCents: 300000, expensesCents: 100000, profitCents: 200000 },
        currentStockValueCents: 475000,
        timeSeries: [
          {
            period: today,
            label: today,
            incomeCents: 125000,
            expensesCents: 69500,
            profitCents: 55500,
          },
        ],
      }),
    );

    const onNavigate = vi.fn();
    render(
      <DashboardView
        stats={{
          totalOrders: 5,
          pendingOrders: 1,
          contactingOrders: 1,
          confirmedOrders: 1,
          dispatchedOrders: 1,
          returnedOrders: 0,
          cancelledOrders: 1,
          highPriorityOrders: 0,
          recentImportsCount: 0,
          recentUpdatesCount: 0,
        }}
        orders={[]}
        runtimeConfig={runtimeConfig}
        atlasConnected={true}
        onNavigate={onNavigate}
        onQuickFilter={vi.fn()}
        onSelectOrder={vi.fn()}
      />,
    );

    expect(await screen.findByText('Rs. 555.00')).toBeInTheDocument();
    expect(screen.getByText('Rs. 2,000.00')).toBeInTheDocument();
    expect(screen.getByText('Rs. 4,750.00')).toBeInTheDocument();
    expect(screen.getByText("Today's Profit")).toBeInTheDocument();
    expect(screen.getByText("This Month's Profit")).toBeInTheDocument();
    expect(screen.getByText('Stock Value')).toBeInTheDocument();
  });
});
