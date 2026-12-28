import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductRecord, SupplierRecord } from '@privateprofit/shared';
import { StockPurchasesView } from '@/components/finance/StockPurchasesView';
import { SuppliersView } from '@/components/finance/SuppliersView';
import * as apiClient from '@/services/apiClient';

const sampleProducts: ProductRecord[] = [
  {
    id: 'prod-1',
    name: 'Glow Serum',
    costPriceCents: 30000,
    sellingPriceCents: 95000,
    stockQuantity: 10,
    createdAt: '2026-12-14T04:00:00.000Z',
    updatedAt: '2026-12-14T04:00:00.000Z',
  },
];

const sampleSuppliers: SupplierRecord[] = [
  {
    id: 'sup-active',
    name: 'Lanka Wholesale',
    phone: '0771234567',
    isActive: true,
    createdAt: '2026-12-14T04:00:00.000Z',
    updatedAt: '2026-12-14T04:00:00.000Z',
  },
  {
    id: 'sup-archived',
    name: 'Old Archived Supplier',
    isActive: false,
    createdAt: '2026-12-14T04:00:00.000Z',
    updatedAt: '2026-12-14T04:00:00.000Z',
  },
];

describe('SuppliersView and StockPurchasesView (Step 2)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient, 'getRuntimeConfig').mockResolvedValue({
      backendUrl: 'http://127.0.0.1:43110',
      apiToken: 'test-token',
      platform: 'win32',
      appVersion: '0.1.0',
      isPackaged: false,
    });
    vi.spyOn(apiClient, 'fetchStockPurchasesApi').mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
  });

  it('creates and archives a supplier in SuppliersView', async () => {
    const user = userEvent.setup();
    const onCreateSupplier = vi.fn().mockResolvedValue(undefined);
    const onUpdateSupplier = vi.fn().mockResolvedValue(undefined);

    render(
      <SuppliersView
        suppliers={sampleSuppliers}
        onCreateSupplier={onCreateSupplier}
        onUpdateSupplier={onUpdateSupplier}
      />,
    );

    // Active filter is default, so archived supplier is hidden initially
    expect(screen.getByText('Lanka Wholesale')).toBeInTheDocument();
    expect(screen.queryByText('Old Archived Supplier')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Supplier Name'), 'Kandy Traders');
    await user.click(screen.getByRole('button', { name: /Add Supplier/i }));

    await waitFor(() => {
      expect(onCreateSupplier).toHaveBeenCalledWith({
        name: 'Kandy Traders',
        phone: undefined,
        notes: undefined,
      });
    });

    await user.click(screen.getByRole('button', { name: /Archive/i }));
    expect(onUpdateSupplier).toHaveBeenCalledWith('sup-active', { isActive: false });
  });

  it('excludes archived suppliers from purchase select, previews total/unit cost, and submits cents', async () => {
    const user = userEvent.setup();
    const createSpy = vi.spyOn(apiClient, 'createStockPurchaseApi').mockResolvedValue({
      id: 'pur-1',
      productId: 'prod-1',
      productName: 'Glow Serum',
      supplierId: 'sup-active',
      supplierName: 'Lanka Wholesale',
      quantity: 20,
      unitPriceCents: 35000,
      transportCostCents: 50000,
      totalCostCents: 750000,
      purchaseDate: '2026-12-14T00:00:00.000Z',
      paymentStatus: 'PAID',
      createdAt: '2026-12-14T04:00:00.000Z',
      updatedAt: '2026-12-14T04:00:00.000Z',
    });
    const onPurchaseCreated = vi.fn().mockResolvedValue(undefined);

    render(
      <StockPurchasesView
        runtimeConfig={null}
        products={sampleProducts}
        suppliers={sampleSuppliers}
        onPurchaseCreated={onPurchaseCreated}
        onToast={vi.fn()}
      />,
    );

    const supplierSelect = screen.getByLabelText('Supplier (Active)');
    expect(supplierSelect).toHaveTextContent('Lanka Wholesale');
    expect(supplierSelect).not.toHaveTextContent('Old Archived Supplier');

    await user.selectOptions(screen.getByLabelText('Product'), 'prod-1');
    await user.selectOptions(supplierSelect, 'sup-active');
    await user.clear(screen.getByLabelText('Quantity'));
    await user.type(screen.getByLabelText('Quantity'), '20');
    await user.type(screen.getByLabelText('Unit Price (LKR)'), '350');
    await user.clear(screen.getByLabelText('Transport Cost (LKR)'));
    await user.type(screen.getByLabelText('Transport Cost (LKR)'), '500');

    expect(screen.getByTestId('purchase-total-preview')).toHaveTextContent('Rs. 7,500.00');
    expect(screen.getByTestId('purchase-unit-cost-preview')).toHaveTextContent('Rs. 375.00');

    await user.click(screen.getByRole('button', { name: /Save Purchase/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          productId: 'prod-1',
          supplierId: 'sup-active',
          quantity: 20,
          unitPriceCents: 35000,
          transportCostCents: 50000,
          paymentStatus: 'PAID',
        }),
      );
      expect(onPurchaseCreated).toHaveBeenCalled();
    });
  });

  it('shows validation errors for invalid quantity and negative unit price', async () => {
    const user = userEvent.setup();
    render(
      <StockPurchasesView
        runtimeConfig={null}
        products={sampleProducts}
        suppliers={sampleSuppliers}
        onPurchaseCreated={vi.fn()}
        onToast={vi.fn()}
      />,
    );

    await user.clear(screen.getByLabelText('Quantity'));
    await user.type(screen.getByLabelText('Quantity'), '0');
    await user.type(screen.getByLabelText('Unit Price (LKR)'), '-5');
    await user.click(screen.getByRole('button', { name: /Save Purchase/i }));

    expect(await screen.findByText(/Quantity must be a whole number > 0/i)).toBeInTheDocument();
    expect(screen.getByText(/Unit price must be >= 0/i)).toBeInTheDocument();
  });
});
