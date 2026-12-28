import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, Package, Pencil, Plus, Search } from 'lucide-react';
import { DesktopRuntimeConfig, ProductRecord, UnmatchedOrderProduct } from '@privateprofit/shared';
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
  sellingPriceLkr: z
    .string()
    .trim()
    .min(1, 'Selling price is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Selling price must be a non-negative amount with up to 2 decimals',
    }),
});

type ProductFormValues = z.infer<typeof productFormSchema>;

function toProductPayload(values: ProductFormValues): ProductPayload {
  return {
    name: values.name.trim(),
    sellingPriceCents: Math.round(Number(values.sellingPriceLkr.trim()) * 100),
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
      sellingPriceLkr: '',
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
      sellingPriceLkr: '',
    },
  });

  const onCreateSubmit = async (values: ProductFormValues) => {
    setCreateError(null);
    try {
      await onCreateProduct(toProductPayload(values));
      resetCreate({ name: '', sellingPriceLkr: '' });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to add product.');
    }
  };

  const openEditModal = (product: ProductRecord) => {
    setEditError(null);
    setEditingProduct(product);
    resetEdit({
      name: product.name,
      sellingPriceLkr: ((product.sellingPriceCents ?? 0) / 100).toFixed(2),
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
          <h2 className="text-base font-semibold text-foreground">Add Product</h2>
          <p className="text-xs text-muted-foreground">
            Stock and cost are added through Stock Purchases.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateSubmit(onCreateSubmit)} className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="create-product-name" className="mb-1 block text-xs font-medium text-muted-foreground">
                Product Name
              </label>
              <Input
                id="create-product-name"
                {...registerCreate('name')}
                placeholder="e.g., Glow Serum"
              />
              {createErrors.name && (
                <p className="mt-1 text-xs text-destructive">{createErrors.name.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="create-product-selling-price" className="mb-1 block text-xs font-medium text-muted-foreground">
                Selling Price (LKR)
              </label>
              <Input
                id="create-product-selling-price"
                {...registerCreate('sellingPriceLkr')}
                inputMode="decimal"
                placeholder="e.g., 950.00"
                className="tabular-nums"
              />
              {createErrors.sellingPriceLkr && (
                <p className="mt-1 text-xs text-destructive">{createErrors.sellingPriceLkr.message}</p>
              )}
            </div>

            <div className="flex items-end">
              <Button type="submit" className="h-9 w-full" disabled={isCreating}>
                <Plus className="h-4 w-4" />
                {isCreating ? 'Adding...' : 'Add Product'}
              </Button>
            </div>
          </form>
          {createError && <p className="mt-2 text-xs text-destructive">{createError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-brand" />
            <h2 className="text-base font-semibold text-foreground tabular-nums">
              Products ({visibleProducts.length})
            </h2>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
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
          <div className="max-h-[calc(100vh-320px)] min-h-[240px] overflow-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3 text-right">Selling Price (LKR)</th>
                  <th className="px-4 py-3 text-right">Cost Price (LKR)</th>
                  <th className="px-4 py-3 text-right">Stock Qty</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      {products.length === 0 ? (
                        <div className="flex flex-col items-center gap-2">
                          <span>No products added yet. Add your first product to track stock and costs.</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => document.getElementById('create-product-name')?.focus()}
                          >
                            Add your first product
                          </Button>
                        </div>
                      ) : (
                        'No products match your search.'
                      )}
                    </td>
                  </tr>
                ) : (
                  visibleProducts.map((product) => (
                    <tr key={product.id} className="hover:bg-muted/50">
                      <td className="px-4 py-2.5 font-medium text-foreground">{product.name}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                        {formatCurrencyLKR((product.sellingPriceCents ?? 0) / 100)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                        {formatCurrencyLKR(product.costPriceCents / 100)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                        {product.stockQuantity}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground tabular-nums">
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
              <AlertCircle className="h-4 w-4 text-warning" />
              <h2 className="text-base font-semibold text-foreground">
                Order product names not found in Products ({unmatched.length})
              </h2>
            </div>
            <p className="text-xs text-muted-foreground">
              Create matching products above before dispatching orders with these names.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-border bg-muted/70 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Order Product Name</th>
                  <th className="px-4 py-2.5 text-right">Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {unmatched.map((item) => (
                  <tr key={item.name} className="hover:bg-muted/50">
                    <td className="px-4 py-2 font-medium text-foreground">{item.name}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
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
        description="Update product name and selling price (LKR)."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSubmit(onEditSubmit)} className="space-y-4">
          <div>
            <label htmlFor="edit-product-name" className="mb-1 block text-xs font-medium text-muted-foreground">
              Product Name
            </label>
            <Input id="edit-product-name" {...registerEdit('name')} />
            {editErrors.name && (
              <p className="mt-1 text-xs text-destructive">{editErrors.name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="edit-product-selling-price" className="mb-1 block text-xs font-medium text-muted-foreground">
              Selling Price (LKR)
            </label>
            <Input
              id="edit-product-selling-price"
              {...registerEdit('sellingPriceLkr')}
              inputMode="decimal"
              className="tabular-nums"
            />
            {editErrors.sellingPriceLkr && (
              <p className="mt-1 text-xs text-destructive">{editErrors.sellingPriceLkr.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/50 p-3">
            <div>
              <label htmlFor="edit-product-cost" className="mb-1 block text-xs font-medium text-muted-foreground">
                Cost Price (LKR)
              </label>
              <Input
                id="edit-product-cost"
                value={editingProduct ? (editingProduct.costPriceCents / 100).toFixed(2) : ''}
                readOnly
                disabled
                className="tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="edit-product-stock" className="mb-1 block text-xs font-medium text-muted-foreground">
                Stock Quantity
              </label>
              <Input
                id="edit-product-stock"
                value={editingProduct ? String(editingProduct.stockQuantity) : ''}
                readOnly
                disabled
                className="tabular-nums"
              />
            </div>
            <p className="col-span-2 text-xs text-muted-foreground">
              Cost price and stock quantity are updated automatically through Stock Purchases, dispatch, and returns.
            </p>
          </div>

          {editError && <p className="text-xs text-destructive">{editError}</p>}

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
