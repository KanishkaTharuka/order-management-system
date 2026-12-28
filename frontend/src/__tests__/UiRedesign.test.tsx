import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ORDER_STATUSES, OrderRecord, ProductRecord } from '@privateprofit/shared';
import {
  FILTERS_OPEN_STORAGE_KEY,
  OrderFilterToolbar,
} from '@/components/orders/OrderFilterToolbar';
import { OrdersTable } from '@/components/orders/OrdersTable';
import { statusColors } from '@/components/orders/statusColors';
import {
  ALL_ORDER_COLUMNS_VISIBLE,
  DEFAULT_ORDER_COLUMN_VISIBILITY,
  getColumnStorageKey,
  loadOrderColumnVisibility,
  OrderColumnId,
  OrderColumnVisibility,
  saveOrderColumnVisibility,
} from '@/components/orders/orderColumns';
import { SettingsView } from '@/components/settings/SettingsView';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button } from '@/components/ui/Button';
import { DEV_SAMPLE_LOCATIONS, DEV_SAMPLE_ORDERS } from '@/data/devSampleData';
import { DEFAULT_ORDER_FILTERS } from '@/hooks/usePrivateProfitStore';
import {
  COLOR_ROWS_BY_STATUS_STORAGE_KEY,
  THEME_STORAGE_KEY,
  ThemeProvider,
} from '@/hooks/useTheme';

function OrdersColumnHarness({ userKey = 'ceylon-glow' }: { userKey?: string }) {
  const [visibility, setVisibility] = useState<OrderColumnVisibility>(() =>
    loadOrderColumnVisibility(userKey),
  );

  const handleToggle = (id: OrderColumnId) => {
    if (id === 'customerName' || id === 'status') return;
    const next = { ...visibility, [id]: !visibility[id] };
    setVisibility(next);
    saveOrderColumnVisibility(next, userKey);
  };

  return (
    <div>
      <OrderFilterToolbar
        filters={DEFAULT_ORDER_FILTERS}
        onChange={vi.fn()}
        onReset={vi.fn()}
        locations={DEV_SAMPLE_LOCATIONS}
        products={['Glow Serum']}
        columnVisibility={visibility}
        onToggleColumn={handleToggle}
        onResetColumns={() => {
          const next = { ...DEFAULT_ORDER_COLUMN_VISIBILITY };
          setVisibility(next);
          saveOrderColumnVisibility(next, userKey);
        }}
        onShowAllColumns={() => {
          const next = { ...ALL_ORDER_COLUMNS_VISIBLE };
          setVisibility(next);
          saveOrderColumnVisibility(next, userKey);
        }}
      />
      <OrdersTable
        orders={DEV_SAMPLE_ORDERS}
        total={DEV_SAMPLE_ORDERS.length}
        page={1}
        pageSize={10}
        totalPages={1}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectOrder={vi.fn()}
        onChangeStatus={vi.fn()}
        onCopyPhone={vi.fn()}
        columnVisibility={visibility}
      />
    </div>
  );
}

describe('UI Redesign: Theme, Column Customization & Phone Cell', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('persists theme mode selection in localStorage and applies dark class', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Theme: Dark' }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    unmount();

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
    expect(screen.getByRole('button', { name: 'Theme: Dark' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Theme: Light' }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('persists Orders column visibility, enforces required columns, and handles stale keys', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      getColumnStorageKey('ceylon-glow'),
      JSON.stringify({ customerName: false, status: false, removedColumn: false, district: false }),
    );

    const { unmount } = render(<OrdersColumnHarness userKey="ceylon-glow" />);

    // Required columns remain visible even if tampered in localStorage
    const table = screen.getByRole('table');
    expect(within(table).getByText('Customer')).toBeInTheDocument();
    expect(within(table).getByText('Status')).toBeInTheDocument();
    expect(within(table).queryByText('District')).not.toBeInTheDocument();

    // Open Columns dropdown
    await user.click(screen.getByRole('button', { name: 'Customize columns' }));
    const menu = screen.getByRole('menu');

    const customerCheckbox = within(menu).getByLabelText(/Customer/i);
    const statusCheckbox = within(menu).getByLabelText(/Status/i);
    expect(customerCheckbox).toBeDisabled();
    expect(statusCheckbox).toBeDisabled();

    // Show all columns
    await user.click(within(menu).getByRole('button', { name: 'Show all' }));
    expect(within(screen.getByRole('table')).getByText('Notes')).toBeInTheDocument();

    unmount();

    // Re-render and verify persisted state
    render(<OrdersColumnHarness userKey="ceylon-glow" />);
    expect(within(screen.getByRole('table')).getByText('Notes')).toBeInTheDocument();
  });

  it('renders phone number on one line with secondary phone and copies without triggering row click', async () => {
    const user = userEvent.setup();
    const onCopyPhone = vi.fn();
    const onSelectOrder = vi.fn();

    const orderWithSecondary: OrderRecord = {
      ...DEV_SAMPLE_ORDERS[0],
      phoneNumber: '0771234567',
      secondaryPhoneNumber: '0112345678',
    };

    render(
      <OrdersTable
        orders={[orderWithSecondary]}
        total={1}
        page={1}
        pageSize={10}
        totalPages={1}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectOrder={onSelectOrder}
        onChangeStatus={vi.fn()}
        onCopyPhone={onCopyPhone}
      />,
    );

    const telLink = screen.getByRole('link', { name: '0771234567' });
    expect(telLink).toHaveAttribute('href', 'tel:0771234567');
    expect(telLink.closest('div')).toHaveClass('whitespace-nowrap');
    expect(screen.getByText('0112345678')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy phone 0771234567' }));
    expect(onCopyPhone).toHaveBeenCalledWith('0771234567');
    expect(onSelectOrder).not.toHaveBeenCalled();
  });

  it('toggles collapsible Orders filter panel, persists state, and shows hidden filter count', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <OrderFilterToolbar
        title="All Orders"
        filters={{ ...DEFAULT_ORDER_FILTERS, status: 'PENDING', district: 'Colombo' }}
        onChange={vi.fn()}
        onReset={vi.fn()}
        locations={DEV_SAMPLE_LOCATIONS}
        products={['Glow Serum']}
      />,
    );

    const toggleBtn = screen.getByRole('button', { name: 'Toggle filters' });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(toggleBtn).toHaveTextContent('2');

    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(window.localStorage.getItem(FILTERS_OPEN_STORAGE_KEY)).toBe('true');

    unmount();

    render(
      <OrderFilterToolbar
        title="All Orders"
        filters={DEFAULT_ORDER_FILTERS}
        onChange={vi.fn()}
        onReset={vi.fn()}
        locations={DEV_SAMPLE_LOCATIONS}
        products={['Glow Serum']}
      />,
    );
    expect(screen.getByRole('button', { name: 'Toggle filters' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('preserves Button foreground text color classes alongside custom text-13 size class', () => {
    render(
      <div>
        <Button variant="primary">Primary Action</Button>
        <Button variant="secondary">Secondary Action</Button>
        <Button variant="outline">Outline Action</Button>
        <Button variant="ghost">Ghost Action</Button>
        <Button variant="destructive">Destructive Action</Button>
        <Button variant="success">Success Action</Button>
      </div>,
    );

    expect(screen.getByRole('button', { name: 'Primary Action' })).toHaveClass(
      'bg-primary',
      'text-primary-foreground',
      'text-13',
    );
    expect(screen.getByRole('button', { name: 'Secondary Action' })).toHaveClass(
      'bg-secondary',
      'text-secondary-foreground',
      'text-13',
    );
    expect(screen.getByRole('button', { name: 'Outline Action' })).toHaveClass(
      'bg-surface',
      'text-foreground',
      'text-13',
    );
    expect(screen.getByRole('button', { name: 'Ghost Action' })).toHaveClass(
      'text-muted-foreground',
      'text-13',
    );
    expect(screen.getByRole('button', { name: 'Destructive Action' })).toHaveClass(
      'bg-destructive',
      'text-destructive-foreground',
      'text-13',
    );
    expect(screen.getByRole('button', { name: 'Success Action' })).toHaveClass(
      'bg-success',
      'text-success-foreground',
      'text-13',
    );
  });

  it('renders Orders stock cell for active statuses (normal, low, out of stock, no match) and hides for dispatched', () => {
    const productStockByName = new Map<string, ProductRecord>([
      [
        'glow serum',
        {
          id: 'p1',
          name: 'Glow Serum',
          costPriceCents: 30000,
          sellingPriceCents: 95000,
          stockQuantity: 12,
          createdAt: '2026-12-14T00:00:00.000Z',
          updatedAt: '2026-12-14T00:00:00.000Z',
        },
      ],
      [
        'hair oil',
        {
          id: 'p2',
          name: 'Hair Oil',
          costPriceCents: 20000,
          sellingPriceCents: 65000,
          stockQuantity: 5,
          createdAt: '2026-12-14T00:00:00.000Z',
          updatedAt: '2026-12-14T00:00:00.000Z',
        },
      ],
      [
        'face wash',
        {
          id: 'p3',
          name: 'Face Wash',
          costPriceCents: 15000,
          sellingPriceCents: 45000,
          stockQuantity: 0,
          createdAt: '2026-12-14T00:00:00.000Z',
          updatedAt: '2026-12-14T00:00:00.000Z',
        },
      ],
    ]);

    const base = DEV_SAMPLE_ORDERS[0];
    const testOrders: OrderRecord[] = [
      { ...base, id: 'o1', orderId: 'TT-1', product: '  glow serum ', status: 'PENDING' },
      { ...base, id: 'o2', orderId: 'TT-2', product: 'Hair Oil', status: 'CONTACTING_CUSTOMER' },
      { ...base, id: 'o3', orderId: 'TT-3', product: 'Face Wash', status: 'CONFIRMED' },
      { ...base, id: 'o4', orderId: 'TT-4', product: 'Unknown Item', status: 'PENDING' },
      { ...base, id: 'o5', orderId: 'TT-5', product: 'Glow Serum', status: 'DISPATCHED' },
    ];

    render(
      <OrdersTable
        orders={testOrders}
        total={testOrders.length}
        page={1}
        pageSize={10}
        totalPages={1}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectOrder={vi.fn()}
        onChangeStatus={vi.fn()}
        onCopyPhone={vi.fn()}
        productStockByName={productStockByName}
        lowStockThreshold={5}
      />,
    );

    const rows = screen.getAllByRole('row');
    // rows[0] is header; rows[1..5] are testOrders
    expect(within(rows[1]).getByText('Stock: 12')).toBeInTheDocument();
    expect(within(rows[1]).queryByText('Low')).not.toBeInTheDocument();
    expect(within(rows[1]).queryByText('Out of stock')).not.toBeInTheDocument();

    expect(within(rows[2]).getByText('Stock: 5')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Low')).toBeInTheDocument();

    expect(within(rows[3]).getByText('Stock: 0')).toBeInTheDocument();
    expect(within(rows[3]).getByText('Out of stock')).toBeInTheDocument();

    expect(within(rows[4]).queryByText(/Stock:/)).not.toBeInTheDocument();
    expect(within(rows[5]).queryByText(/Stock:/)).not.toBeInTheDocument();
  });

  it('maps each order status to a unique color tint and 3px left border without brand red', () => {
    const base = DEV_SAMPLE_ORDERS[0];
    const allStatusOrders: OrderRecord[] = ORDER_STATUSES.map((status, index) => ({
      ...base,
      id: `ord-st-${index}`,
      orderId: `TT-ST-${index}`,
      status,
    }));

    render(
      <OrdersTable
        orders={allStatusOrders}
        total={allStatusOrders.length}
        page={1}
        pageSize={25}
        totalPages={1}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        isLoading={false}
        error={null}
        onRetry={vi.fn()}
        onResetFilters={vi.fn()}
        onSelectOrder={vi.fn()}
        onChangeStatus={vi.fn()}
        onCopyPhone={vi.fn()}
        selectedOrderId="ord-st-0"
      />,
    );

    const rows = screen.getAllByRole('row').slice(1);
    const seenRowClasses = new Set<string>();

    ORDER_STATUSES.forEach((status, idx) => {
      const tokens = statusColors[status];
      expect(tokens.row).not.toMatch(/ed352b|red-/i);
      expect(tokens.borderLeft).toContain('border-l-[3px]');
      seenRowClasses.add(tokens.row);

      const row = rows[idx];
      expect(row).toHaveAttribute('data-status', status);
      expect(row.className).toContain('border-l-[3px]');
      if (idx === 0) {
        expect(row).toHaveAttribute('aria-selected', 'true');
        expect(row.className).toContain(tokens.rowSelected);
      } else {
        expect(row.className).toContain(tokens.row);
      }
    });

    expect(seenRowClasses.size).toBe(ORDER_STATUSES.length);
  });

  it('toggles Color rows by order status off, removes row tint classes, and persists after remount', async () => {
    const user = userEvent.setup();
    const pendingOrder: OrderRecord = { ...DEV_SAMPLE_ORDERS[0], status: 'PENDING' };

    const renderHarness = () =>
      render(
        <ThemeProvider>
          <SettingsView
            settings={{
              refreshIntervalMs: 8000,
              autoSyncEnabled: true,
              defaultPriority: 'MEDIUM',
              pinLockEnabled: true,
            }}
            onUpdateSettings={vi.fn()}
            runtimeConfig={null}
            dbConnected={true}
            profile={{
              configured: true,
              companyName: 'Ceylon Glow Store',
              logoDataUrl: null,
              wizardCompleted: true,
              updatedAt: null,
            }}
            activeTab="general"
            onChangeTab={vi.fn()}
            onUpdateProfile={vi.fn()}
            onUploadLogo={vi.fn()}
            onDeleteLogo={vi.fn()}
            onLockNow={vi.fn()}
            onBackupDatabase={vi.fn()}
            onDownloadBackup={vi.fn()}
            onChangePin={vi.fn()}
            onToast={vi.fn()}
          />
          <OrdersTable
            orders={[pendingOrder]}
            total={1}
            page={1}
            pageSize={25}
            totalPages={1}
            onPageChange={vi.fn()}
            onPageSizeChange={vi.fn()}
            isLoading={false}
            error={null}
            onRetry={vi.fn()}
            onResetFilters={vi.fn()}
            onSelectOrder={vi.fn()}
            onChangeStatus={vi.fn()}
            onCopyPhone={vi.fn()}
          />
        </ThemeProvider>,
      );

    const { unmount } = renderHarness();

    const toggle = screen.getByRole('switch', { name: 'Color rows by order status' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    const rowBefore = screen.getAllByRole('row')[1];
    expect(rowBefore.className).toContain(statusColors.PENDING.row);
    expect(rowBefore.className).toContain('border-l-[3px]');

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(window.localStorage.getItem(COLOR_ROWS_BY_STATUS_STORAGE_KEY)).toBe('false');

    const rowAfter = screen.getAllByRole('row')[1];
    expect(rowAfter.className).not.toContain(statusColors.PENDING.row);
    expect(rowAfter.className).not.toContain('border-l-[3px]');
    expect(rowAfter.className).toContain('bg-surface');

    unmount();
    renderHarness();

    expect(screen.getByRole('switch', { name: 'Color rows by order status' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    const rowRemounted = screen.getAllByRole('row')[1];
    expect(rowRemounted.className).not.toContain(statusColors.PENDING.row);
    expect(rowRemounted.className).not.toContain('border-l-[3px]');
  });

  it('opens Restore from backup confirmation modal and requires typing RESTORE', async () => {
    const user = userEvent.setup();
    const selectRestoreFile = vi
      .fn()
      .mockResolvedValue({ canceled: false, filePath: 'C:\\backups\\pp-backup.db' });
    const onInspectRestoreBackup = vi.fn().mockResolvedValue({
      fileName: 'pp-backup.db',
      fileSizeBytes: 24576,
      modifiedAt: '2026-12-28T10:00:00.000Z',
      ordersCount: 15,
      productsCount: 4,
      latestOrderDate: '2026-12-27T14:30:00.000Z',
    });
    const onRestoreDatabase = vi.fn().mockResolvedValue(undefined);

    window.privateProfitAPI = {
      getRuntimeConfig: vi.fn(),
      ping: vi.fn(),
      getPinStatus: vi.fn(),
      setupPin: vi.fn(),
      verifyPin: vi.fn(),
      lockSession: vi.fn(),
      changePin: vi.fn(),
      saveAtlasUri: vi.fn(),
      selectImportFile: vi.fn(),
      selectExportSavePath: vi.fn(),
      selectBackupSavePath: vi.fn(),
      selectRestoreFile,
    };

    try {
      render(
        <SettingsView
          settings={{
            refreshIntervalMs: 8000,
            autoSyncEnabled: true,
            defaultPriority: 'MEDIUM',
            pinLockEnabled: true,
          }}
          onUpdateSettings={vi.fn()}
          runtimeConfig={null}
          dbConnected={true}
          profile={{
            configured: true,
            companyName: 'Ceylon Glow Store',
            logoDataUrl: null,
            wizardCompleted: true,
            updatedAt: null,
          }}
          activeTab="security"
          onChangeTab={vi.fn()}
          onUpdateProfile={vi.fn()}
          onUploadLogo={vi.fn()}
          onDeleteLogo={vi.fn()}
          onLockNow={vi.fn()}
          onBackupDatabase={vi.fn()}
          onInspectRestoreBackup={onInspectRestoreBackup}
          onRestoreDatabase={onRestoreDatabase}
          onDownloadBackup={vi.fn()}
          onChangePin={vi.fn()}
          onToast={vi.fn()}
        />,
      );

      await user.click(screen.getByRole('button', { name: /Restore from backup/i }));

      expect(onInspectRestoreBackup).toHaveBeenCalledWith('C:\\backups\\pp-backup.db');
      expect(await screen.findByText('Restore Database from Backup')).toBeInTheDocument();
      expect(screen.getByText('pp-backup.db')).toBeInTheDocument();
      expect(screen.getByText(/15 orders/i)).toBeInTheDocument();

      const confirmBtn = screen.getByRole('button', { name: 'Restore Database' });
      expect(confirmBtn).toBeDisabled();

      await user.type(screen.getByLabelText(/Type RESTORE to confirm/i), 'RESTORE');
      expect(confirmBtn).toBeEnabled();

      await user.click(confirmBtn);
      expect(onRestoreDatabase).toHaveBeenCalledWith('C:\\backups\\pp-backup.db');
    } finally {
      delete window.privateProfitAPI;
    }
  });
});
