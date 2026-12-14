import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderRecord } from '@toms/shared';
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
      screen.getByText('Dispatched orders are locked. Return handling comes later.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm Order/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancel Order/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Dispatch Order/i })).not.toBeInTheDocument();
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
