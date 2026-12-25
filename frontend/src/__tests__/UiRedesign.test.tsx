import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderRecord } from '@toms/shared';
import {
  FILTERS_OPEN_STORAGE_KEY,
  OrderFilterToolbar,
} from '@/components/orders/OrderFilterToolbar';
import { OrdersTable } from '@/components/orders/OrdersTable';
import {
  ALL_ORDER_COLUMNS_VISIBLE,
  DEFAULT_ORDER_COLUMN_VISIBILITY,
  getColumnStorageKey,
  loadOrderColumnVisibility,
  OrderColumnId,
  OrderColumnVisibility,
  saveOrderColumnVisibility,
} from '@/components/orders/orderColumns';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button } from '@/components/ui/Button';
import { DEV_SAMPLE_LOCATIONS, DEV_SAMPLE_ORDERS } from '@/data/devSampleData';
import { DEFAULT_ORDER_FILTERS } from '@/hooks/useTomsStore';
import { THEME_STORAGE_KEY, ThemeProvider } from '@/hooks/useTheme';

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
});
