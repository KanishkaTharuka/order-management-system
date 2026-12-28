import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderRecord } from '@privateprofit/shared';
import { OrderDetailModal } from '@/components/orders/OrderDetailModal';
import { ProductsView } from '@/components/products/ProductsView';
import { DEV_SAMPLE_LOCATIONS } from '@/data/devSampleData';
import * as apiClient from '@/services/apiClient';

describe('Step 4 Frontend: Dispatched Order Lock & Unmatched Products', () => {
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

  it('locks status changes and quantity/amount editing on dispatched orders with financeRecorded=true', () => {
    const dispatchedOrder: OrderRecord = {
      id: 'ord-disp-1',
      orderId: 'TT-950',
      customerName: 'Nimal Perera',
      phoneNumber: '0771234567',
      address: '10 Main St',
      province: 'Western Province',
      district: 'Colombo',
      city: 'Colombo',
      product: 'Glow Serum',
      quantity: 1,
      orderAmount: 950,
      status: 'DISPATCHED',
      priority: 'MEDIUM',
      callOutcome: 'ANSWERED',
      notes: '',
      importedDate: '2026-12-14T04:00:00.000Z',
      updatedDate: '2026-12-14T05:00:00.000Z',
      exportedAt: null,
      financeRecorded: true,
      dispatchedAt: '2026-12-14T05:00:00.000Z',
      version: 2,
    };

    render(
      <OrderDetailModal
        order={dispatchedOrder}
        locations={DEV_SAMPLE_LOCATIONS}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onCopyPhone={vi.fn()}
      />,
    );

    expect(
      screen.getByText(
        'Dispatched orders are locked. Use Mark as Returned if the customer returns this order.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm Order/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel Order/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dispatch Order/i })).not.toBeInTheDocument();
  });

  it('opens Mark as Returned dialog prefilled with shipping fee, requires condition, and submits return', async () => {
    vi.spyOn(apiClient, 'fetchFinanceSettingsApi').mockResolvedValue({
      id: 'settings-1',
      packagingCostCents: 2000,
      shippingFeeCents: 30000,
      lowStockThreshold: 5,
      updatedAt: '2026-12-14T00:00:00.000Z',
    });
    const onReturnOrder = vi.fn().mockResolvedValue(undefined);

    const dispatchedOrder: OrderRecord = {
      id: 'ord-disp-2',
      orderId: 'TT-951',
      customerName: 'Kamal Silva',
      phoneNumber: '0779876543',
      address: '20 Galle Rd',
      province: 'Western Province',
      district: 'Colombo',
      city: 'Colombo',
      product: 'Glow Serum',
      quantity: 1,
      orderAmount: 950,
      status: 'DISPATCHED',
      priority: 'MEDIUM',
      callOutcome: 'ANSWERED',
      notes: '',
      importedDate: '2026-12-14T04:00:00.000Z',
      updatedDate: '2026-12-14T05:00:00.000Z',
      exportedAt: null,
      financeRecorded: true,
      dispatchedAt: '2026-12-14T05:00:00.000Z',
      version: 2,
    };

    render(
      <OrderDetailModal
        order={dispatchedOrder}
        locations={DEV_SAMPLE_LOCATIONS}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onReturnOrder={onReturnOrder}
        onCopyPhone={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Mark as Returned/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Return Courier Fee/i)).toHaveValue('300.00');
    });

    fireEvent.click(screen.getByRole('button', { name: /Confirm Return/i }));
    expect(
      screen.getByText('Please select a return condition (Resellable or Damaged).'),
    ).toBeInTheDocument();
    expect(onReturnOrder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText(/Damaged \(Return loss\)/i));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Return/i }));

    await waitFor(() => {
      expect(onReturnOrder).toHaveBeenCalledWith('ord-disp-2', {
        condition: 'DAMAGED',
        returnCourierFeeCents: 30000,
        note: undefined,
        expectedVersion: 2,
      });
    });
  });

  it('locks RETURNED orders completely in OrderDetailModal', () => {
    const returnedOrder: OrderRecord = {
      id: 'ord-ret-1',
      orderId: 'TT-952',
      customerName: 'Saman Kumara',
      phoneNumber: '0771112233',
      address: '5 Kandy Rd',
      province: 'Central Province',
      district: 'Kandy',
      city: 'Kandy',
      product: 'Glow Serum',
      quantity: 1,
      orderAmount: 950,
      status: 'RETURNED',
      priority: 'MEDIUM',
      callOutcome: 'ANSWERED',
      notes: '',
      importedDate: '2026-12-14T04:00:00.000Z',
      updatedDate: '2026-12-14T06:00:00.000Z',
      exportedAt: null,
      financeRecorded: true,
      dispatchedAt: '2026-12-14T05:00:00.000Z',
      returnedAt: '2026-12-14T06:00:00.000Z',
      returnCondition: 'DAMAGED',
      returnCourierFeeCents: 30000,
      version: 3,
    };

    render(
      <OrderDetailModal
        order={returnedOrder}
        locations={DEV_SAMPLE_LOCATIONS}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onReturnOrder={vi.fn()}
        onCopyPhone={vi.fn()}
      />,
    );

    expect(
      screen.getByText('Returned orders are locked and cannot be edited.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Return Loss (Damaged)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Changes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark as Returned/i })).not.toBeInTheDocument();
  });

  it('shows unmatched order product names on ProductsView', async () => {
    vi.spyOn(apiClient, 'fetchUnmatchedOrderProductsApi').mockResolvedValue([
      { name: 'Ring Light 12-inch', orderCount: 4 },
    ]);

    render(
      <ProductsView
        products={[]}
        onCreateProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(/Order product names not found in Products/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Ring Light 12-inch')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });
});
