import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProductRecord } from '@toms/shared';
import { ProductsView } from '@/components/products/ProductsView';
import * as apiClient from '@/services/apiClient';

const sampleProducts: ProductRecord[] = [
  {
    id: 'prod-1',
    name: 'Glow Serum',
    costPriceCents: 125000,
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

  it('displays products with LKR cost price and stock quantity', () => {
    render(
      <ProductsView
        products={sampleProducts}
        onCreateProduct={vi.fn()}
        onUpdateProduct={vi.fn()}
      />,
    );

    expect(screen.getByText('Glow Serum')).toBeInTheDocument();
    expect(screen.getByText('Rs. 1,250.00')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
  });

  it('validates cost >= 0 and integer stock >= 0, and submits integer cents on create', async () => {
    const user = userEvent.setup();
    const onCreateProduct = vi.fn().mockResolvedValue(undefined);

    render(
      <ProductsView
        products={sampleProducts}
        onCreateProduct={onCreateProduct}
        onUpdateProduct={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText('Product Name'), 'Ring Light');
    await user.type(screen.getByLabelText('Cost Price (LKR)'), '-10');
    await user.clear(screen.getByLabelText('Stock Quantity'));
    await user.type(screen.getByLabelText('Stock Quantity'), '2.5');
    await user.click(screen.getByRole('button', { name: /Add Product/i }));

    expect(
      await screen.findByText(/Cost must be a non-negative amount/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Stock must be a whole number >= 0/i)).toBeInTheDocument();
    expect(onCreateProduct).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Cost Price (LKR)'));
    await user.type(screen.getByLabelText('Cost Price (LKR)'), '3499.50');
    await user.clear(screen.getByLabelText('Stock Quantity'));
    await user.type(screen.getByLabelText('Stock Quantity'), '15');
    await user.click(screen.getByRole('button', { name: /Add Product/i }));

    await waitFor(() => {
      expect(onCreateProduct).toHaveBeenCalledWith({
        name: 'Ring Light',
        costPriceCents: 349950,
        stockQuantity: 15,
      });
    });
  });

  it('opens edit modal and submits updated costPriceCents and stockQuantity', async () => {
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

    await user.clear(editCostInput);
    await user.type(editCostInput, '1500.00');
    await user.clear(editStockInput);
    await user.type(editStockInput, '40');
    await user.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(onUpdateProduct).toHaveBeenCalledWith('prod-1', {
        name: 'Glow Serum',
        costPriceCents: 150000,
        stockQuantity: 40,
      });
    });
  });
});
