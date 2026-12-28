import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderFilterState, OrderRecord } from '@privateprofit/shared';
import App from '@/App';
import { OrdersTable } from '@/components/orders/OrdersTable';
import { DEV_SAMPLE_LOCATIONS, DEV_SAMPLE_ORDERS } from '@/data/devSampleData';
import * as apiClient from '@/services/apiClient';

let mockOrdersState: OrderRecord[] = [];

function applyMockFilters(orders: OrderRecord[], filters: OrderFilterState) {
  return orders.filter((o) => {
    if (filters.status !== 'ALL' && o.status !== filters.status) return false;
    if (filters.priority !== 'ALL' && o.priority !== filters.priority) return false;
    if (filters.district && o.district !== filters.district) return false;
    if (filters.city && o.city !== filters.city) return false;
    return true;
  });
}

describe('PrivateProfit Frontend UI (Phase 4 API Integration)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    mockOrdersState = DEV_SAMPLE_ORDERS.map((o) => ({ ...o }));

    vi.spyOn(apiClient, 'getRuntimeConfig').mockResolvedValue({
      backendUrl: 'http://127.0.0.1:43110',
      apiToken: 'test-token',
      platform: 'win32',
      appVersion: '0.1.0',
      isPackaged: false,
    });

    vi.spyOn(apiClient, 'fetchHealth').mockResolvedValue({
      status: 'ok',
      service: 'PrivateProfit Local API',
      version: '0.1.0',
      environment: 'test',
      timestamp: new Date().toISOString(),
      database: {
        configured: true,
        connected: true,
        message: 'Connected to local SQLite database.',
      },
    });

    vi.spyOn(apiClient, 'fetchDashboardStats').mockImplementation(async () => ({
      totalOrders: mockOrdersState.length,
      pendingOrders: mockOrdersState.filter((o) => o.status === 'PENDING').length,
      contactingOrders: mockOrdersState.filter((o) => o.status === 'CONTACTING_CUSTOMER').length,
      confirmedOrders: mockOrdersState.filter((o) => o.status === 'CONFIRMED').length,
      dispatchedOrders: mockOrdersState.filter((o) => o.status === 'DISPATCHED').length,
      returnedOrders: mockOrdersState.filter((o) => o.status === 'RETURNED').length,
      cancelledOrders: mockOrdersState.filter((o) => o.status === 'CANCELLED').length,
      highPriorityOrders: mockOrdersState.filter((o) => o.priority === 'HIGH').length,
      recentImportsCount: mockOrdersState.length,
      recentUpdatesCount: mockOrdersState.length,
    }));

    vi.spyOn(apiClient, 'fetchDashboardOverviewApi').mockResolvedValue({
      from: '2026-12-01',
      to: '2026-12-20',
      previousFrom: '2026-11-11',
      previousTo: '2026-11-30',
      groupBy: 'day',
      kpis: {
        totalOrders: { value: mockOrdersState.length, previousValue: 2, changePct: 50 },
        pendingOrders: { value: 1, previousValue: 1, changePct: 0 },
        dispatchedOrders: { value: 1, previousValue: 1, changePct: 0 },
        returnRatePct: { value: 0, previousValue: 0, changePct: null },
        incomeCents: { value: 150000, previousValue: 100000, changePct: 50 },
        expensesCents: { value: 50000, previousValue: 40000, changePct: 25 },
        netProfitCents: { value: 100000, previousValue: 60000, changePct: 66.7 },
        profitMarginPct: { value: 66.7, previousValue: 60, changePct: 11.2 },
      },
      attention: {
        pendingConfirmationCount: 1,
        awaitingDispatchCount: 1,
        lowStockThreshold: 5,
        lowStockCount: 0,
        lowStockProducts: [],
        expensesExceedIncome: false,
        returnRatePct: 0,
        highReturnRate: false,
      },
      series: [],
      funnel: { total: mockOrdersState.length, confirmed: 2, dispatched: 1, returned: 0, cancelled: 0 },
      topProducts: [],
      expenseCategories: [],
    });

    vi.spyOn(apiClient, 'fetchOrders').mockImplementation(async (_cfg, filters, page, limit) => {
      const items = applyMockFilters(mockOrdersState, filters);
      return {
        items,
        total: items.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(items.length / limit)),
        counts: {
          all: mockOrdersState.length,
          pending: mockOrdersState.filter((o) => o.status === 'PENDING').length,
          contacting: mockOrdersState.filter((o) => o.status === 'CONTACTING_CUSTOMER').length,
          confirmed: mockOrdersState.filter((o) => o.status === 'CONFIRMED').length,
          dispatched: mockOrdersState.filter((o) => o.status === 'DISPATCHED').length,
          returned: mockOrdersState.filter((o) => o.status === 'RETURNED').length,
          cancelled: mockOrdersState.filter((o) => o.status === 'CANCELLED').length,
        },
        products: Array.from(new Set(mockOrdersState.map((o) => o.product))),
      };
    });

    vi.spyOn(apiClient, 'fetchLocations').mockResolvedValue(DEV_SAMPLE_LOCATIONS);
    vi.spyOn(apiClient, 'fetchProductsApi').mockResolvedValue([]);
    vi.spyOn(apiClient, 'fetchSuppliersApi').mockResolvedValue([]);
    vi.spyOn(apiClient, 'fetchImportHistoryApi').mockResolvedValue([]);
    vi.spyOn(apiClient, 'fetchExportHistoryApi').mockResolvedValue([]);
    vi.spyOn(apiClient, 'fetchProfileApi').mockResolvedValue({
      configured: true,
      companyName: 'Ceylon Glow Store',
      logoDataUrl: null,
      wizardCompleted: true,
      updatedAt: null,
    });
    vi.spyOn(apiClient, 'updateProfileApi').mockImplementation(async (_cfg, payload) => ({
      configured: true,
      companyName: payload.companyName,
      logoDataUrl: null,
      wizardCompleted: payload.wizardCompleted ?? true,
      updatedAt: new Date().toISOString(),
    }));

    vi.spyOn(apiClient, 'updateOrderApi').mockImplementation(async (_cfg, id, patch) => {
      let updated!: OrderRecord;
      mockOrdersState = mockOrdersState.map((o) => {
        if (o.id !== id) return o;
        updated = {
          ...o,
          ...(patch as Partial<OrderRecord>),
          version: o.version + 1,
          updatedDate: new Date().toISOString(),
        };
        return updated;
      });
      return updated;
    });
  });

  it('shows the PIN lock screen on startup and unlocks with valid PIN', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText('PrivateProfit')).toBeInTheDocument();
    const pinInput = screen.getByLabelText('App PIN');

    await user.type(pinInput, '9999');
    await user.click(screen.getByRole('button', { name: /unlock workspace/i }));
    expect(screen.getByText(/incorrect pin/i)).toBeInTheDocument();

    await user.type(pinInput, '1234');
    await user.click(screen.getByRole('button', { name: /unlock workspace/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    });
    expect(screen.getByText('Total Orders')).toBeInTheDocument();
  });

  it('renders Dashboard statistics and supports combined filters on All Orders', async () => {
    const user = userEvent.setup();
    render(<App initialUnlocked />);

    const main = screen.getByRole('main');
    await waitFor(() => {
      expect(within(main).getByText('Total Orders')).toBeInTheDocument();
      expect(within(main).getByText('Pending')).toBeInTheDocument();
      expect(within(main).getAllByText('Dispatched').length).toBeGreaterThan(0);
      expect(within(main).getByText('Return Rate')).toBeInTheDocument();
      expect(within(main).getByText('Net Profit')).toBeInTheDocument();
    });
    expect(within(main).queryByText('High-Priority Orders')).not.toBeInTheDocument();
    expect(within(main).queryByText('Recently Imported (48h)')).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('button', { name: /all orders/i }));

    await waitFor(() => {
      expect(screen.getByText('Nuwan Bandara')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Toggle filters' }));
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'PENDING');
    await user.selectOptions(screen.getByLabelText('Filter by district'), 'Kandy');

    await waitFor(() => {
      expect(screen.getByText('Nuwan Bandara')).toBeInTheDocument();
      expect(screen.queryByText('Kavindi Perera')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /reset filters/i }));
    await waitFor(() => {
      expect(screen.getByText('Kavindi Perera')).toBeInTheDocument();
    });
  });

  it('allows changing order status directly from the table via API', async () => {
    const user = userEvent.setup();
    render(<App initialUnlocked />);

    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('button', { name: /all orders/i }));

    const statusSelect = await screen.findByLabelText(
      'Change status for TT-20261209-1003',
    );
    await user.selectOptions(statusSelect, 'CONFIRMED');

    await waitFor(() => {
      expect(apiClient.updateOrderApi).toHaveBeenCalledWith(
        expect.anything(),
        'ord-003',
        expect.objectContaining({ status: 'CONFIRMED', expectedVersion: 3 }),
      );
    });
  });

  it('validates form fields and enforces manual confirmation without auto-cancelling failed calls', async () => {
    const user = userEvent.setup();
    render(<App initialUnlocked />);

    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    await user.click(within(nav).getByRole('button', { name: /pending orders/i }));
    const inspectBtn = await screen.findByRole('button', {
      name: /inspect order TT-20261209-1002/i,
    });
    await user.click(inspectBtn);

    const dialog = screen.getByRole('dialog');
    const phoneInput = within(dialog).getByDisplayValue('0719876543');
    await user.clear(phoneInput);
    await user.type(phoneInput, 'abc');
    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    expect(within(dialog).getByText('Enter a valid phone number')).toBeInTheDocument();

    await user.clear(phoneInput);
    await user.type(phoneInput, '0719876543');
    const selects = within(dialog).getAllByRole('combobox');
    const callOutcomeSelect = selects[selects.length - 1];
    await user.selectOptions(callOutcomeSelect, 'NO_ANSWER');
    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(apiClient.updateOrderApi).toHaveBeenCalledWith(
        expect.anything(),
        'ord-002',
        expect.objectContaining({
          callOutcome: 'NO_ANSWER',
          status: 'PENDING',
        }),
      );
    });
  });

  it('renders loading and error states properly in OrdersTable', () => {
    const noop = vi.fn();
    const { rerender } = render(
      <OrdersTable
        orders={[]}
        total={0}
        page={1}
        pageSize={10}
        totalPages={1}
        onPageChange={noop}
        onPageSizeChange={noop}
        isLoading
        error={null}
        onRetry={noop}
        onResetFilters={noop}
        onSelectOrder={noop}
        onChangeStatus={noop}
        onCopyPhone={noop}
      />,
    );
    expect(screen.getByText('Loading orders...')).toBeInTheDocument();

    rerender(
      <OrdersTable
        orders={DEV_SAMPLE_ORDERS}
        total={DEV_SAMPLE_ORDERS.length}
        page={1}
        pageSize={10}
        totalPages={1}
        onPageChange={noop}
        onPageSizeChange={noop}
        isLoading={false}
        error="Database timeout"
        onRetry={noop}
        onResetFilters={noop}
        onSelectOrder={noop}
        onChangeStatus={noop}
        onCopyPhone={noop}
      />,
    );
    expect(screen.getByText('Unable to load orders')).toBeInTheDocument();
    expect(screen.getByText('Database timeout')).toBeInTheDocument();
  });

  it('keeps OrderDetailModal open on 409 conflict and allows reloading latest order', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'updateOrderApi').mockImplementationOnce(async (_cfg, id) => {
      mockOrdersState = mockOrdersState.map((o) =>
        o.id === id ? { ...o, customerName: 'Updated By Mac', version: o.version + 1 } : o,
      );
      throw new apiClient.ApiError(
        'This order was updated on another device.',
        409,
        'VERSION_CONFLICT',
      );
    });

    render(<App initialUnlocked />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /all orders/i }));
    await waitFor(() => {
      expect(screen.getByText('Nuwan Bandara')).toBeInTheDocument();
    });

    const row = screen.getByText('Nuwan Bandara').closest('tr')!;
    await user.click(within(row).getByRole('button', { name: /inspect order/i }));

    const dialog = screen.getByRole('dialog');
    const nameInput = within(dialog).getByDisplayValue('Nuwan Bandara');
    await user.clear(nameInput);
    await user.type(nameInput, 'Local Edit');
    await user.click(within(dialog).getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toBeInTheDocument();
    });
    expect(within(dialog).getByText(/sync conflict/i)).toBeInTheDocument();
    // Preserves user's edit until they explicitly reload
    expect(within(dialog).getByDisplayValue('Local Edit')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /reload latest order/i }));
    expect(within(dialog).getByDisplayValue('Updated By Mac')).toBeInTheDocument();
  });

  it('displays database connection issue banner when database is disconnected', async () => {
    vi.spyOn(apiClient, 'fetchHealth').mockResolvedValue({
      status: 'ok',
      service: 'PrivateProfit Local API',
      version: '0.1.0',
      environment: 'test',
      timestamp: new Date().toISOString(),
      database: {
        configured: false,
        connected: false,
        message: 'SQLite database is not initialized.',
      },
    });

    render(<App initialUnlocked />);

    await waitFor(() => {
      expect(screen.getByText('Database Connection Issue')).toBeInTheDocument();
    });
    expect(
      screen.getByText('SQLite database is not initialized.'),
    ).toBeInTheDocument();
  });

  it('opens Settings -> About when clicking Powered by KaniBiz in the sidebar', async () => {
    const user = userEvent.setup();
    render(<App initialUnlocked />);

    await waitFor(() => {
      expect(screen.getByText('Powered by KaniBiz')).toBeInTheDocument();
    });

    await user.click(screen.getByText('Powered by KaniBiz'));
    expect(screen.getByText(/0775397531/)).toBeInTheDocument();
    expect(screen.getByText(/kanishkatharuka500@gmail.com/)).toBeInTheDocument();
  });

  it('shows the first-run Setup Wizard when wizardCompleted is false', async () => {
    vi.spyOn(apiClient, 'fetchProfileApi').mockResolvedValue({
      configured: false,
      companyName: '',
      logoDataUrl: null,
      wizardCompleted: false,
      updatedAt: null,
    });

    const user = userEvent.setup();
    render(<App initialUnlocked />);

    await waitFor(() => {
      expect(screen.getByText('Your Business Profile')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/company \/ store name/i), 'Lanka Crafts');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByText('Default Order Costs')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /skip for now/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    });
  });
});
