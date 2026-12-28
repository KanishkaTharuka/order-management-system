import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesktopRuntimeConfig, FinanceReportSummary } from '@privateprofit/shared';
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

    render(<ReportsView runtimeConfig={runtimeConfig} dbConnected={true} />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    expect((await screen.findAllByText('Rs. 1,250.00')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Rs. 695.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Rs. 555.00').length).toBeGreaterThanOrEqual(1);
    expect(
      await screen.findByLabelText('Profit Over Time chart', {}, { timeout: 5000 }),
    ).toBeInTheDocument();

    // Switch to Categories tab to inspect category breakdowns
    await user.click(screen.getByRole('tab', { name: 'Categories' }));
    expect(screen.getByText('Order Sales')).toBeInTheDocument();
    expect(screen.getByText('Product Cost')).toBeInTheDocument();

    // Switch to Stock tab to inspect stock value
    await user.click(screen.getByRole('tab', { name: 'Stock' }));
    expect(screen.getByText('Rs. 4,750.00')).toBeInTheDocument();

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

  it('hides empty periods by default and reveals them when Show empty periods is toggled', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'fetchFinanceReportSummaryApi').mockResolvedValue(
      makeSummary({
        timeSeries: [
          {
            period: '2026-12-01',
            label: '2026-12-01',
            incomeCents: 0,
            expensesCents: 0,
            profitCents: 0,
          },
          {
            period: '2026-12-02',
            label: '2026-12-02',
            incomeCents: 125000,
            expensesCents: 69500,
            profitCents: 55500,
          },
        ],
      }),
    );

    render(<ReportsView runtimeConfig={runtimeConfig} dbConnected={true} />);

    expect(await screen.findByText('2026-12-02')).toBeInTheDocument();
    expect(screen.queryByText('2026-12-01')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 1 of 2 periods')).toBeInTheDocument();

    const toggle = screen.getByLabelText('Show empty periods');
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    expect(toggle).toBeChecked();
    expect(screen.getByText('2026-12-01')).toBeInTheDocument();
    expect(screen.getByText('Showing 2 of 2 periods')).toBeInTheDocument();
  });

  it('shows error state when report fetch fails', async () => {
    vi.spyOn(apiClient, 'fetchFinanceReportSummaryApi').mockRejectedValue(
      new Error('Report query failed'),
    );

    render(<ReportsView runtimeConfig={runtimeConfig} dbConnected={true} />);

    expect(await screen.findByText('Report query failed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
