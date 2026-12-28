import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductRecord } from '@privateprofit/shared';
import { ProductsView } from '@/components/products/ProductsView';
import * as apiClient from '@/services/apiClient';

const sampleProducts: ProductRecord[] = [
  {
    id: 'prod-1',
    name: 'Glow Serum',
    costPriceCents: 125000,
    sellingPriceCents: 195000,
    stockQuantity: 20,
    createdAt: '2026-12-14T04:00:00.000Z',
    updatedAt: '2026-12-14T04:00:00.000Z',
  },
];

describe('ProductsView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(apiClient, 'getRuntimeConfig').mockResolvedValue({
      backendUrl: 'http://127.0.0.1:43110',
      apiToken: 'test-token',
      platform: 'win32',
      appVersion: '0.1.0',
      isPackaged: false,
    });
    vi.spyOn(apiClient, 'fetchUnmatchedOrderProductsApi').mockResolvedValue([]);
  });

  it('displays products with LKR selling price, cost price, and stock quantity', () => {
    render(
      <ProductsView
        products={sampleProducts}
        onCreateProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
      />,
    );

    expect(screen.getByText('Glow Serum')).toBeInTheDocument();
    expect(screen.getByText('Rs. 1,950.00')).toBeInTheDocument();
    expect(screen.getByText('Rs. 1,250.00')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
  });

  it('create form omits cost/stock inputs, shows stock-purchases hint, validates selling price >= 0, and submits only name and sellingPriceCents', async () => {
    const user = userEvent.setup();
    const onCreateProduct = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductsView
        products={sampleProducts}
        onCreateProduct={onCreateProduct}
        onUpdateProduct={vi.fn()}
      />,
    );

    expect(screen.getByText('Stock and cost are added through Stock Purchases.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Cost Price (LKR)')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Stock Quantity')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Product Name'), 'Ring Light');
    await user.type(screen.getByLabelText('Selling Price (LKR)'), '-10');
    await user.click(screen.getByRole('button', { name: /Add Product/i }));

    expect(
      await screen.findByText(/Selling price must be a non-negative amount/i),
    ).toBeInTheDocument();
    expect(onCreateProduct).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Selling Price (LKR)'));
    await user.type(screen.getByLabelText('Selling Price (LKR)'), '950');
    await user.click(screen.getByRole('button', { name: /Add Product/i }));

    await waitFor(() => {
      expect(onCreateProduct).toHaveBeenCalledWith({
        name: 'Ring Light',
        sellingPriceCents: 95000,
      });
    });
  });

  it('opens edit modal with read-only cost/stock and submits updated name and sellingPriceCents only', async () => {
    const user = userEvent.setup();
    const onUpdateProduct = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductsView
        products={sampleProducts}
        onCreateProduct={vi.fn()}
        onUpdateProduct={onUpdateProduct}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Edit/i }));

    const editCostInput = await screen.findByLabelText('Cost Price (LKR)', {
      selector: '#edit-product-cost',
    });
    const editStockInput = screen.getByLabelText('Stock Quantity', {
      selector: '#edit-product-stock',
    });
    expect(editCostInput).toBeDisabled();
    expect(editStockInput).toBeDisabled();
    expect(
      screen.getByText(/updated automatically through Stock Purchases, dispatch, and returns/i),
    ).toBeInTheDocument();

    const editSellingInput = screen.getByLabelText('Selling Price (LKR)', {
      selector: '#edit-product-selling-price',
    });
    await user.clear(editSellingInput);
    await user.type(editSellingInput, '2200.50');
    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(onUpdateProduct).toHaveBeenCalledWith('prod-1', {
        name: 'Glow Serum',
        sellingPriceCents: 220050,
      });
    });
  });
});
