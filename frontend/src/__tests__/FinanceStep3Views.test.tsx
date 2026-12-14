import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdvertisingView } from '@/components/finance/AdvertisingView';
import { FinanceEntriesView } from '@/components/finance/FinanceEntriesView';
import { FinanceSettingsView } from '@/components/finance/FinanceSettingsView';
import * as apiClient from '@/services/apiClient';

describe('Finance Step 3 Views (Income/Expenses, Advertising, Finance Settings)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient, 'getRuntimeConfig').mockResolvedValue({
      backendUrl: 'http://127.0.0.1:43110',
      apiToken: 'test-token',
      platform: 'win32',
      appVersion: '0.1.0',
      isPackaged: false,
    });
  });

  it('creates a manual expense and shows filtered total in FinanceEntriesView', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'fetchFinanceCategoriesApi').mockResolvedValue([
      {
        id: 'cat-1',
        type: 'EXPENSE',
        name: 'Other',
        isSystem: true,
        isActive: true,
        createdAt: '2026-12-14T00:00:00.000Z',
        updatedAt: '2026-12-14T00:00:00.000Z',
      },
    ]);
    vi.spyOn(apiClient, 'fetchFinanceEntriesApi').mockResolvedValue({
      items: [
        {
          id: 'ent-1',
          type: 'EXPENSE',
          date: '2026-12-14',
          amountCents: 150000,
          category: 'Other',
          note: 'Tape',
          source: 'MANUAL',
          isReversal: false,
          createdAt: '2026-12-14T00:00:00.000Z',
          updatedAt: '2026-12-14T00:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      filteredTotalCents: 150000,
    });
    const createSpy = vi.spyOn(apiClient, 'createFinanceEntryApi').mockResolvedValue({
      id: 'ent-2',
      type: 'EXPENSE',
      date: '2026-12-14',
      amountCents: 50000,
      category: 'Other',
      source: 'MANUAL',
      isReversal: false,
      createdAt: '2026-12-14T00:00:00.000Z',
      updatedAt: '2026-12-14T00:00:00.000Z',
    });

    render(<FinanceEntriesView type="EXPENSE" runtimeConfig={null} onToast={vi.fn()} />);

    expect(await screen.findByTestId('filtered-total')).toHaveTextContent('Rs. 1,500.00');

    await user.selectOptions(screen.getByLabelText('Category'), 'Other');
    await user.type(screen.getByLabelText('Amount (LKR)'), '500');
    await user.click(screen.getByRole('button', { name: /Add Expense/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          type: 'EXPENSE',
          category: 'Other',
          amountCents: 50000,
        }),
      );
    });
  });

  it('shows confirmation dialog when choosing a past start date in AdvertisingView', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'fetchAdSpendRuleApi').mockResolvedValue({
      id: 'rule-1',
      dailyAmountCents: 0,
      startDate: '2026-12-14',
      isActive: false,
      lastGeneratedDate: null,
      updatedAt: '2026-12-14T00:00:00.000Z',
    });
    vi.spyOn(apiClient, 'fetchFinanceEntriesApi').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 100,
      totalPages: 1,
      filteredTotalCents: 0,
    });
    const saveRuleSpy = vi.spyOn(apiClient, 'saveAdSpendRuleApi').mockResolvedValue({
      id: 'rule-1',
      dailyAmountCents: 200000,
      startDate: '2026-12-12',
      isActive: true,
      lastGeneratedDate: '2026-12-14',
      updatedAt: '2026-12-14T00:00:00.000Z',
      createdCount: 3,
    });

    render(<AdvertisingView runtimeConfig={null} onToast={vi.fn()} />);

    const amountInput = await screen.findByLabelText('Daily Amount (LKR)');
    await user.clear(amountInput);
    await user.type(amountInput, '2000');

    const dateInput = screen.getByLabelText('Start Date');
    await user.clear(dateInput);
    await user.type(dateInput, '2026-12-12');

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Save Rule/i }));

    expect(await screen.findByText(/Confirm Past Start Date/i)).toBeInTheDocument();
    expect(saveRuleSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Confirm & Create/i }));
    await waitFor(() => {
      expect(saveRuleSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          dailyAmountCents: 200000,
          startDate: '2026-12-12',
          isActive: true,
        }),
      );
    });
  });

  it('validates and saves FinanceSettingsView in integer cents', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'fetchFinanceSettingsApi').mockResolvedValue({
      id: 'set-1',
      packagingCostCents: 5000,
      shippingFeeCents: 35000,
      updatedAt: '2026-12-14T00:00:00.000Z',
    });
    const saveSpy = vi.spyOn(apiClient, 'saveFinanceSettingsApi').mockResolvedValue({
      id: 'set-1',
      packagingCostCents: 7500,
      shippingFeeCents: 40000,
      updatedAt: '2026-12-14T00:00:00.000Z',
    });

    render(<FinanceSettingsView runtimeConfig={null} onToast={vi.fn()} />);

    const pkgInput = await screen.findByLabelText('Packaging Cost per Order (LKR)');
    const shipInput = screen.getByLabelText('Customer Shipping Fee / Courier Cost (LKR)');

    await user.clear(pkgInput);
    await user.type(pkgInput, '75');
    await user.clear(shipInput);
    await user.type(shipInput, '400');
    await user.click(screen.getByRole('button', { name: /Save Finance Settings/i }));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith(expect.anything(), {
        packagingCostCents: 7500,
        shippingFeeCents: 40000,
      });
    });
  });
});
