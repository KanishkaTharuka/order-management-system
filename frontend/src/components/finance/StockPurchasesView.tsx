import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, ShoppingBag } from 'lucide-react';
import {
  DesktopRuntimeConfig,
  ProductRecord,
  PurchasePaymentStatus,
  StockPurchaseRecord,
  SupplierRecord,
} from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Select, Textarea } from '@/components/ui/FormControls';
import {
  createStockPurchaseApi,
  fetchStockPurchasesApi,
  getRuntimeConfig,
  updateStockPurchaseApi,
} from '@/services/apiClient';
import { formatCurrencyLKR } from '@/utils/formatters';

function getTodayColombo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

function formatColomboDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

const purchaseCreateSchema = z.object({
  productId: z.string().min(1, 'Product is required'),
  supplierId: z.string().min(1, 'Supplier is required'),
  quantity: z
    .string()
    .trim()
    .refine((val) => /^\d+$/.test(val) && Number.parseInt(val, 10) >= 1, {
      message: 'Quantity must be a whole number > 0',
    }),
  unitPriceLkr: z
    .string()
    .trim()
    .min(1, 'Unit price is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Unit price must be >= 0 (max 2 decimals)',
    }),
  transportCostLkr: z
    .string()
    .trim()
    .refine((val) => val === '' || (/^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0), {
      message: 'Transport cost must be >= 0 (max 2 decimals)',
    }),
  purchaseDate: z.string().min(1, 'Purchase date is required'),
  paymentStatus: z.enum(['PAID', 'UNPAID']),
  notes: z.string().trim().max(500).optional(),
});

type PurchaseCreateValues = z.infer<typeof purchaseCreateSchema>;

const purchaseEditSchema = z.object({
  paymentStatus: z.enum(['PAID', 'UNPAID']),
  notes: z.string().trim().max(500).optional(),
});

type PurchaseEditValues = z.infer<typeof purchaseEditSchema>;

interface StockPurchasesViewProps {
  runtimeConfig: DesktopRuntimeConfig | null;
  products: ProductRecord[];
  suppliers: SupplierRecord[];
  onPurchaseCreated: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', title: string, description: string) => void;
}

export function StockPurchasesView({
  runtimeConfig,
  products,
  suppliers,
  onPurchaseCreated,
  onToast,
}: StockPurchasesViewProps) {
  const activeSuppliers = useMemo(() => suppliers.filter((s) => s.isActive), [suppliers]);

  const [items, setItems] = useState<StockPurchaseRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [filterSupplierId, setFilterSupplierId] = useState('');
  const [filterProductId, setFilterProductId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'OLDEST' | 'HIGHEST_TOTAL'>('NEWEST');

  const [editingPurchase, setEditingPurchase] = useState<StockPurchaseRecord | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const res = await fetchStockPurchasesApi(cfg, {
        search: search.trim() || undefined,
        supplierId: filterSupplierId || undefined,
        productId: filterProductId || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sortBy,
        page,
        limit: 10,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      onToast(
        'error',
        'Failed to load purchases',
        err instanceof Error ? err.message : 'Unable to fetch stock purchases.',
      );
    } finally {
      setLoading(false);
    }
  }, [runtimeConfig, search, filterSupplierId, filterProductId, dateFrom, dateTo, sortBy, page, onToast]);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases]);

  const {
    register: registerCreate,
    handleSubmit: handleCreateSubmit,
    watch: watchCreate,
    reset: resetCreate,
    formState: { errors: createErrors, isSubmitting: isCreating },
  } = useForm<PurchaseCreateValues>({
    resolver: zodResolver(purchaseCreateSchema),
    defaultValues: {
      productId: '',
      supplierId: '',
      quantity: '1',
      unitPriceLkr: '',
      transportCostLkr: '0',
      purchaseDate: getTodayColombo(),
      paymentStatus: 'PAID',
      notes: '',
    },
  });

  const watchedQty = watchCreate('quantity');
  const watchedUnitPrice = watchCreate('unitPriceLkr');
  const watchedTransport = watchCreate('transportCostLkr');

  const preview = useMemo(() => {
    const qty = /^\d+$/.test(watchedQty ?? '') ? Number.parseInt(watchedQty, 10) : 0;
    const unitCents =
      /^\d+(\.\d{1,2})?$/.test(watchedUnitPrice ?? '') ? Math.round(Number(watchedUnitPrice) * 100) : 0;
    const transportCents =
      watchedTransport === ''
        ? 0
        : /^\d+(\.\d{1,2})?$/.test(watchedTransport ?? '')
          ? Math.round(Number(watchedTransport) * 100)
          : 0;

    if (qty <= 0) {
      return { totalCents: 0, newUnitCostCents: 0 };
    }
    return {
      totalCents: qty * unitCents + transportCents,
      newUnitCostCents: Math.round(unitCents + transportCents / qty),
    };
  }, [watchedQty, watchedUnitPrice, watchedTransport]);

  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    reset: resetEdit,
    formState: { isSubmitting: isEditing },
  } = useForm<PurchaseEditValues>({
    resolver: zodResolver(purchaseEditSchema),
    defaultValues: { paymentStatus: 'PAID', notes: '' },
  });

  const onCreateSubmit = async (values: PurchaseCreateValues) => {
    setCreateError(null);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createStockPurchaseApi(cfg, {
        productId: values.productId,
        supplierId: values.supplierId,
        quantity: Number.parseInt(values.quantity, 10),
        unitPriceCents: Math.round(Number(values.unitPriceLkr) * 100),
        transportCostCents: values.transportCostLkr
          ? Math.round(Number(values.transportCostLkr) * 100)
          : 0,
        purchaseDate: values.purchaseDate,
        paymentStatus: values.paymentStatus,
        notes: values.notes?.trim() || undefined,
      });

      resetCreate({
        productId: '',
        supplierId: '',
        quantity: '1',
        unitPriceLkr: '',
        transportCostLkr: '0',
        purchaseDate: getTodayColombo(),
        paymentStatus: 'PAID',
        notes: '',
      });
      setPage(1);
      await Promise.all([onPurchaseCreated(), loadPurchases()]);
      onToast('success', 'Stock purchase recorded', 'Product stock and cost price updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to record purchase.';
      setCreateError(msg);
      onToast('error', 'Purchase failed', msg);
    }
  };

  const openEditModal = (purchase: StockPurchaseRecord) => {
    setEditError(null);
    setEditingPurchase(purchase);
    resetEdit({
      paymentStatus: purchase.paymentStatus,
      notes: purchase.notes ?? '',
    });
  };

  const onEditSubmit = async (values: PurchaseEditValues) => {
    if (!editingPurchase) return;
    setEditError(null);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateStockPurchaseApi(cfg, editingPurchase.id, {
        paymentStatus: values.paymentStatus as PurchasePaymentStatus,
        notes: values.notes?.trim() ?? '',
      });
      setEditingPurchase(null);
      await loadPurchases();
      onToast('success', 'Purchase updated', 'Payment status and notes saved.');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update purchase.');
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-foreground">Record Stock Purchase</h2>
          <p className="text-xs text-muted-foreground">
            Increases product stock and updates the product&apos;s unit cost to{' '}
            <span className="font-medium text-foreground">unit price + (transport / qty)</span>.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateSubmit(onCreateSubmit)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="purchase-product" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Product
                </label>
                <Select id="purchase-product" {...registerCreate('productId')}>
                  <option value="">Select product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Stock: {p.stockQuantity})
                    </option>
                  ))}
                </Select>
                {createErrors.productId && (
                  <p className="mt-1 text-xs text-destructive">{createErrors.productId.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="purchase-supplier" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Supplier (Active)
                </label>
                <Select id="purchase-supplier" {...registerCreate('supplierId')}>
                  <option value="">Select supplier...</option>
                  {activeSuppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
                {createErrors.supplierId && (
                  <p className="mt-1 text-xs text-destructive">{createErrors.supplierId.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="purchase-quantity" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Quantity
                </label>
                <Input id="purchase-quantity" {...registerCreate('quantity')} inputMode="numeric" className="tabular-nums" />
                {createErrors.quantity && (
                  <p className="mt-1 text-xs text-destructive">{createErrors.quantity.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="purchase-unit-price" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Unit Price (LKR)
                </label>
                <Input
                  id="purchase-unit-price"
                  {...registerCreate('unitPriceLkr')}
                  inputMode="decimal"
                  placeholder="e.g., 350.00"
                  className="tabular-nums"
                />
                {createErrors.unitPriceLkr && (
                  <p className="mt-1 text-xs text-destructive">{createErrors.unitPriceLkr.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="purchase-transport" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Transport Cost (LKR)
                </label>
                <Input
                  id="purchase-transport"
                  {...registerCreate('transportCostLkr')}
                  inputMode="decimal"
                  placeholder="0"
                  className="tabular-nums"
                />
                {createErrors.transportCostLkr && (
                  <p className="mt-1 text-xs text-destructive">{createErrors.transportCostLkr.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="purchase-date" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Purchase Date
                </label>
                <Input id="purchase-date" type="date" {...registerCreate('purchaseDate')} className="tabular-nums" />
                {createErrors.purchaseDate && (
                  <p className="mt-1 text-xs text-destructive">{createErrors.purchaseDate.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="purchase-status" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Payment Status
                </label>
                <Select id="purchase-status" {...registerCreate('paymentStatus')}>
                  <option value="PAID">PAID</option>
                  <option value="UNPAID">UNPAID</option>
                </Select>
              </div>

              <div>
                <label htmlFor="purchase-notes" className="mb-1 block text-xs font-medium text-muted-foreground">
                  Notes (optional)
                </label>
                <Input
                  id="purchase-notes"
                  {...registerCreate('notes')}
                  placeholder="Invoice # or remarks"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-4 py-3">
              <div className="flex flex-wrap gap-6 text-sm">
                <div>
                  <span className="text-muted-foreground">Total Cost: </span>
                  <span className="font-semibold text-foreground tabular-nums" data-testid="purchase-total-preview">
                    {formatCurrencyLKR(preview.totalCents / 100)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">New Unit Cost: </span>
                  <span className="font-semibold text-brand tabular-nums" data-testid="purchase-unit-cost-preview">
                    {formatCurrencyLKR(preview.newUnitCostCents / 100)}
                  </span>
                </div>
              </div>

              <Button type="submit" disabled={isCreating}>
                <Plus className="h-4 w-4" />
                {isCreating ? 'Saving...' : 'Save Purchase'}
              </Button>
            </div>
            {createError && <p className="text-xs text-destructive">{createError}</p>}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-brand" />
              <h2 className="text-base font-semibold text-foreground tabular-nums">
                Stock Purchases ({total})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-52">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Search purchases"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search product, supplier..."
                  className="pl-9"
                />
              </div>

              <Select
                aria-label="Filter purchases by supplier"
                value={filterSupplierId}
                onChange={(e) => {
                  setFilterSupplierId(e.target.value);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter purchases by product"
                value={filterProductId}
                onChange={(e) => {
                  setFilterProductId(e.target.value);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="">All Products</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>

              <Input
                aria-label="Date from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-36"
              />
              <Input
                aria-label="Date to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-36"
              />

              <Select
                aria-label="Sort purchases"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as 'NEWEST' | 'OLDEST' | 'HIGHEST_TOTAL');
                  setPage(1);
                }}
                className="w-36"
              >
                <option value="NEWEST">Newest First</option>
                <option value="OLDEST">Oldest First</option>
                <option value="HIGHEST_TOTAL">Highest Total</option>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="max-h-[calc(100vh-340px)] min-h-[240px] overflow-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Unit Price</th>
                  <th className="px-4 py-3 text-right">Transport</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {loading && items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      Loading stock purchases...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <span>No stock purchases recorded yet.</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => document.getElementById('purchase-unit-price')?.focus()}
                        >
                          Record your first purchase
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/50">
                      <td className="px-4 py-2.5 text-muted-foreground tabular-nums">
                        {formatColomboDate(item.purchaseDate)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-foreground">{item.productName}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{item.supplierName}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{item.quantity}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatCurrencyLKR(item.unitPriceCents / 100)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">
                        {formatCurrencyLKR(item.transportCostCents / 100)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                        {formatCurrencyLKR(item.totalCostCents / 100)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                            item.paymentStatus === 'PAID'
                              ? 'border-success-border bg-success-soft text-success'
                              : 'border-warning-border bg-warning-soft text-warning'
                          }`}
                        >
                          {item.paymentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(item)}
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

          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(editingPurchase)}
        onClose={() => setEditingPurchase(null)}
        title="Edit Stock Purchase"
        description="Only payment status and notes can be edited."
        maxWidthClass="max-w-md"
      >
        {editingPurchase && (
          <form onSubmit={handleEditSubmit(onEditSubmit)} className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">
                {editingPurchase.productName} ({editingPurchase.quantity} units)
              </p>
              <p className="tabular-nums">
                Supplier: {editingPurchase.supplierName} · Total:{' '}
                {formatCurrencyLKR(editingPurchase.totalCostCents / 100)}
              </p>
            </div>

            <div>
              <label htmlFor="edit-purchase-status" className="mb-1 block text-xs font-medium text-muted-foreground">
                Payment Status
              </label>
              <Select id="edit-purchase-status" {...registerEdit('paymentStatus')}>
                <option value="PAID">PAID</option>
                <option value="UNPAID">UNPAID</option>
              </Select>
            </div>

            <div>
              <label htmlFor="edit-purchase-notes" className="mb-1 block text-xs font-medium text-muted-foreground">
                Notes
              </label>
              <Textarea id="edit-purchase-notes" {...registerEdit('notes')} />
            </div>

            {editError && <p className="text-xs text-destructive">{editError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingPurchase(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isEditing}>
                {isEditing ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
