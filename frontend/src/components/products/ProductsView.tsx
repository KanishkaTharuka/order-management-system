import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Package, Pencil, Plus, Search } from 'lucide-react';
import { DesktopRuntimeConfig, ProductRecord, UnmatchedOrderProduct } from '@toms/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/FormControls';
import {
  fetchUnmatchedOrderProductsApi,
  getRuntimeConfig,
  ProductPayload,
} from '@/services/apiClient';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';

const productFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Product name is required')
    .max(120, 'Product name is too long'),
  costLkr: z
    .string()
    .trim()
    .min(1, 'Cost price is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Cost must be a non-negative amount with up to 2 decimals',
    }),
  stockQuantity: z
    .string()
    .trim()
    .min(1, 'Stock quantity is required')
    .refine((val) => /^\d+$/.test(val) && Number(val) >= 0, {
      message: 'Stock must be a whole number >= 0',
    }),
});

type ProductFormValues = z.infer<typeof productFormSchema>;

function toProductPayload(values: ProductFormValues): ProductPayload {
  return {
    name: values.name.trim(),
    costPriceCents: Math.round(Number(values.costLkr.trim()) * 100),
    stockQuantity: Number.parseInt(values.stockQuantity.trim(), 10),
  };
}

interface ProductsViewProps {
  runtimeConfig?: DesktopRuntimeConfig | null;
  products: ProductRecord[];
  onCreateProduct: (payload: ProductPayload) => Promise<void>;
  onUpdateProduct: (id: string, patch: Partial<ProductPayload>) => Promise<void>;
}

export function ProductsView({
  runtimeConfig = null,
  products,
  onCreateProduct,
  onUpdateProduct,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [unmatched, setUnmatched] = useState<UnmatchedOrderProduct[]>([]);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cfg = runtimeConfig ?? (await getRuntimeConfig());
        const rows = await fetchUnmatchedOrderProductsApi(cfg);
        if (active) setUnmatched(rows);
      } catch {
        // Ignore if offline or not configured
      }
    })();
    return () => {
      active = false;
    };
  }, [runtimeConfig, products]);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, search]);

  const {
    register: registerCreate,
    handleSubmit: handleCreateSubmit,
    reset: resetCreate,
    formState: { errors: createErrors, isSubmitting: isCreating },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: '',
      costLkr: '',
      stockQuantity: '0',
    },
  });

  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    reset: resetEdit,
    formState: { errors: editErrors, isSubmitting: isEditing },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: '',
      costLkr: '',
      stockQuantity: '0',
    },
  });

  const onCreateSubmit = async (values: ProductFormValues) => {
    setCreateError(null);
    try {
      await onCreateProduct(toProductPayload(values));
      resetCreate({ name: '', costLkr: '', stockQuantity: '0' });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to add product.');
    }
  };

  const openEditModal = (product: ProductRecord) => {
    setEditError(null);
    setEditingProduct(product);
    resetEdit({
      name: product.name,
      costLkr: (product.costPriceCents / 100).toFixed(2),
      stockQuantity: String(product.stockQuantity),
    });
  };

  const onEditSubmit = async (values: ProductFormValues) => {
    if (!editingProduct) return;
    setEditError(null);
    try {
      await onUpdateProduct(editingProduct.id, toProductPayload(values));
      setEditingProduct(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update product.');
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">Add Product</h2>
          <p className="text-xs text-slate-500">
            Set each product&apos;s unit cost price (LKR) and current stock quantity.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateSubmit(onCreateSubmit)} className="grid gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="create-product-name" className="mb-1 block text-xs font-medium text-slate-600">
                Product Name
              </label>
              <Input
                id="create-product-name"
                {...registerCreate('name')}
                placeholder="e.g., Glow Serum"
              />
              {createErrors.name && (
                <p className="mt-1 text-xs text-red-600">{createErrors.name.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="create-product-cost" className="mb-1 block text-xs font-medium text-slate-600">
                Cost Price (LKR)
              </label>
              <Input
                id="create-product-cost"
                {...registerCreate('costLkr')}
                inputMode="decimal"
                placeholder="e.g., 1250.00"
              />
              {createErrors.costLkr && (
                <p className="mt-1 text-xs text-red-600">{createErrors.costLkr.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="create-product-stock" className="mb-1 block text-xs font-medium text-slate-600">
                Stock Quantity
              </label>
              <Input
                id="create-product-stock"
                {...registerCreate('stockQuantity')}
                inputMode="numeric"
                placeholder="e.g., 50"
              />
              {createErrors.stockQuantity && (
                <p className="mt-1 text-xs text-red-600">{createErrors.stockQuantity.message}</p>
              )}
            </div>

            <div className="flex items-end">
              <Button type="submit" className="h-9 w-full" disabled={isCreating}>
                <Plus className="h-4 w-4" />
                {isCreating ? 'Adding...' : 'Add Product'}
              </Button>
            </div>
          </form>
          {createError && <p className="mt-2 text-xs text-red-600">{createError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Products ({visibleProducts.length})
            </h2>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search products"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name..."
              className="pl-9"
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="max-h-[460px] overflow-y-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Cost Price (LKR)</th>
                  <th className="px-4 py-3 text-right">Stock Qty</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleProducts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                      {products.length === 0
                        ? 'No products added yet. Use the form above to add your first product.'
                        : 'No products match your search.'}
                    </td>
                  </tr>
                ) : (
                  visibleProducts.map((product) => (
                    <tr key={product.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{product.name}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-800">
                        {formatCurrencyLKR(product.costPriceCents / 100)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-slate-800">
                        {product.stockQuantity}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-500">
                        {formatDateTime(product.updatedAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(product)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {unmatched.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Order product names not found in Products ({unmatched.length})
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              Create matching products above before dispatching orders with these names.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Order Product Name</th>
                  <th className="px-4 py-2.5 text-right">Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unmatched.map((item) => (
                  <tr key={item.name} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-medium text-slate-900">{item.name}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-slate-700">
                      {item.orderCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        title="Edit Product"
        description="Update product name, cost price (LKR), or stock quantity."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSubmit(onEditSubmit)} className="space-y-4">
          <div>
            <label htmlFor="edit-product-name" className="mb-1 block text-xs font-medium text-slate-600">
              Product Name
            </label>
            <Input id="edit-product-name" {...registerEdit('name')} />
            {editErrors.name && (
              <p className="mt-1 text-xs text-red-600">{editErrors.name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="edit-product-cost" className="mb-1 block text-xs font-medium text-slate-600">
              Cost Price (LKR)
            </label>
            <Input id="edit-product-cost" {...registerEdit('costLkr')} inputMode="decimal" />
            {editErrors.costLkr && (
              <p className="mt-1 text-xs text-red-600">{editErrors.costLkr.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="edit-product-stock" className="mb-1 block text-xs font-medium text-slate-600">
              Stock Quantity
            </label>
            <Input id="edit-product-stock" {...registerEdit('stockQuantity')} inputMode="numeric" />
            {editErrors.stockQuantity && (
              <p className="mt-1 text-xs text-red-600">{editErrors.stockQuantity.message}</p>
            )}
          </div>

          {editError && <p className="text-xs text-red-600">{editError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingProduct(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isEditing}>
              {isEditing ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
