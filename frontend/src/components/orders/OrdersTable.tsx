import { useMemo } from 'react';
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertCircle,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Inbox,
  Loader2,
  Phone,
} from 'lucide-react';
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  OrderRecord,
  OrderStatus,
  ProductRecord,
} from '@privateprofit/shared';
import {
  CallOutcomeBadge,
  PriorityBadge,
  ReturnConditionBadge,
} from '@/components/ui/Badges';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/FormControls';
import { SkeletonLoader } from '@/components/ui/Skeleton';
import { useTheme } from '@/hooks/useTheme';
import { cn, formatCurrencyLKR, formatDateTime } from '@/utils/formatters';
import {
  DEFAULT_ORDER_COLUMN_VISIBILITY,
  OrderColumnVisibility,
  TableDensity,
} from './orderColumns';
import { statusColors } from './statusColors';

interface OrdersTableProps {
  orders: OrderRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onResetFilters: () => void;
  onImportOrders?: () => void;
  onSelectOrder: (order: OrderRecord) => void;
  onChangeStatus: (orderId: string, status: OrderStatus) => void;
  onCopyPhone: (phone: string) => void;
  updatingOrderIds?: string[];
  selectedOrderId?: string | null;
  columnVisibility?: OrderColumnVisibility;
  density?: TableDensity;
  productStockByName?: Map<string, ProductRecord>;
  lowStockThreshold?: number;
}

const STOCK_VISIBLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PENDING',
  'CONTACTING_CUSTOMER',
  'CONFIRMED',
]);

export function OrdersTable({
  orders,
  total,
  page,
  pageSize,
  totalPages,
  onPageChange,
  onPageSizeChange,
  isLoading,
  error,
  onRetry,
  onResetFilters,
  onImportOrders,
  onSelectOrder,
  onChangeStatus,
  onCopyPhone,
  updatingOrderIds = [],
  selectedOrderId = null,
  columnVisibility = DEFAULT_ORDER_COLUMN_VISIBILITY,
  density = 'comfortable',
  productStockByName,
  lowStockThreshold = 5,
}: OrdersTableProps) {
  const { colorRowsByStatus } = useTheme();
  const isCompact = density === 'compact';
  const cellPadding = isCompact ? 'px-3 py-2' : 'px-4 py-3';
  const headPadding = isCompact ? 'px-3 py-2.5' : 'px-4 py-3';

  const columns = useMemo<ColumnDef<OrderRecord>[]>(() => {
    const allDefs: Array<{ id: string; def: ColumnDef<OrderRecord> }> = [
      {
        id: 'customerName',
        def: {
          id: 'customerName',
          accessorKey: 'customerName',
          header: 'Customer',
          cell: ({ row }) => (
            <div className="min-w-[160px] max-w-[220px]">
              <p className="truncate font-medium text-foreground" title={row.original.customerName}>
                {row.original.customerName}
              </p>
              {!columnVisibility.address && row.original.address && (
                <p
                  className="truncate text-xs text-muted-foreground"
                  title={row.original.address}
                >
                  {row.original.address}
                </p>
              )}
            </div>
          ),
        },
      },
      {
        id: 'orderId',
        def: {
          id: 'orderId',
          accessorKey: 'orderId',
          header: 'Order ID',
          cell: ({ row }) => (
            <span className="whitespace-nowrap font-mono text-xs font-medium text-foreground tabular-nums">
              {row.original.orderId}
            </span>
          ),
        },
      },
      {
        id: 'phoneNumber',
        def: {
          id: 'phoneNumber',
          accessorKey: 'phoneNumber',
          header: 'Phone',
          cell: ({ row }) => (
            <div
              className="group/phone min-w-[165px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <a
                  href={`tel:${row.original.phoneNumber}`}
                  className="font-mono text-xs font-medium text-foreground tabular-nums hover:text-brand hover:underline"
                  title={`Call ${row.original.phoneNumber}`}
                >
                  {row.original.phoneNumber}
                </a>
                <button
                  type="button"
                  onClick={() => onCopyPhone(row.original.phoneNumber)}
                  title="Copy phone number"
                  aria-label={`Copy phone ${row.original.phoneNumber}`}
                  className="rounded p-1 text-muted-foreground opacity-60 transition-opacity hover:bg-muted hover:text-foreground group-hover/phone:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
              {row.original.secondaryPhoneNumber && (
                <p className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-muted-foreground tabular-nums">
                  {row.original.secondaryPhoneNumber}
                </p>
              )}
            </div>
          ),
        },
      },
      {
        id: 'address',
        def: {
          id: 'address',
          accessorKey: 'address',
          header: 'Address',
          cell: ({ row }) => (
            <span
              className="block max-w-[220px] truncate text-xs text-muted-foreground"
              title={row.original.address}
            >
              {row.original.address}
            </span>
          ),
        },
      },
      {
        id: 'district',
        def: {
          id: 'district',
          accessorKey: 'district',
          header: 'District',
          cell: ({ row }) => (
            <div className="min-w-[100px]">
              <p className="text-xs font-medium text-foreground">{row.original.district}</p>
              {!columnVisibility.city && (
                <p className="text-[11px] text-muted-foreground">{row.original.city}</p>
              )}
            </div>
          ),
        },
      },
      {
        id: 'city',
        def: {
          id: 'city',
          accessorKey: 'city',
          header: 'City',
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {row.original.city}
            </span>
          ),
        },
      },
      {
        id: 'product',
        def: {
          id: 'product',
          accessorKey: 'product',
          header: 'Product',
          cell: ({ row }) => {
            const matchedProduct = STOCK_VISIBLE_STATUSES.has(row.original.status)
              ? productStockByName?.get(row.original.product.trim().toLowerCase())
              : undefined;
            const stock = matchedProduct?.stockQuantity;

            return (
              <div className="min-w-[130px] max-w-[200px]">
                <p className="truncate text-xs font-medium text-foreground" title={row.original.product}>
                  {row.original.product}
                  {!columnVisibility.quantity && (
                    <span className="ml-1 text-muted-foreground tabular-nums">
                      (×{row.original.quantity})
                    </span>
                  )}
                </p>
                {stock !== undefined && (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      Stock: {stock}
                    </span>
                    {stock <= 0 ? (
                      <span className="inline-flex items-center rounded border border-red-300 bg-red-100 px-1.5 py-px text-[10px] font-semibold text-red-800 dark:border-red-800/70 dark:bg-red-950/70 dark:text-red-300">
                        Out of stock
                      </span>
                    ) : stock <= lowStockThreshold ? (
                      <span className="inline-flex items-center rounded border border-warning-border bg-warning-soft px-1.5 py-px text-[10px] font-semibold text-warning">
                        Low
                      </span>
                    ) : null}
                  </div>
                )}
                {row.original.status === 'RETURNED' && row.original.returnCondition && (
                  <div className="mt-1">
                    <ReturnConditionBadge condition={row.original.returnCondition} />
                  </div>
                )}
              </div>
            );
          },
        },
      },
      {
        id: 'quantity',
        def: {
          id: 'quantity',
          accessorKey: 'quantity',
          header: 'Qty',
          cell: ({ row }) => (
            <span className="text-xs font-medium tabular-nums text-foreground">
              {row.original.quantity}
            </span>
          ),
        },
      },
      {
        id: 'orderAmount',
        def: {
          id: 'orderAmount',
          accessorKey: 'orderAmount',
          header: 'Amount',
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-foreground">
              {formatCurrencyLKR(row.original.orderAmount)}
            </span>
          ),
        },
      },
      {
        id: 'status',
        def: {
          id: 'status',
          accessorKey: 'status',
          header: 'Status',
          cell: ({ row }) => (
            <div onClick={(e) => e.stopPropagation()}>
              <Select
                aria-label={`Change status for ${row.original.orderId}`}
                value={row.original.status}
                disabled={
                  updatingOrderIds.includes(row.original.id) ||
                  row.original.financeRecorded ||
                  row.original.status === 'RETURNED'
                }
                title={
                  row.original.status === 'RETURNED'
                    ? 'Returned orders are locked and cannot be edited.'
                    : row.original.financeRecorded
                      ? 'Dispatched orders are locked. Open order details to mark as returned.'
                      : undefined
                }
                onChange={(e) =>
                  onChangeStatus(row.original.id, e.target.value as OrderStatus)
                }
                className="h-8 min-w-[155px] px-2 text-xs font-medium"
              >
                {ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {ORDER_STATUS_LABELS[st]}
                  </option>
                ))}
              </Select>
            </div>
          ),
        },
      },
      {
        id: 'priority',
        def: {
          id: 'priority',
          accessorKey: 'priority',
          header: 'Priority',
          cell: ({ row }) => <PriorityBadge priority={row.original.priority} />,
        },
      },
      {
        id: 'callOutcome',
        def: {
          id: 'callOutcome',
          accessorKey: 'callOutcome',
          header: 'Call Outcome',
          cell: ({ row }) => <CallOutcomeBadge outcome={row.original.callOutcome} />,
        },
      },
      {
        id: 'notes',
        def: {
          id: 'notes',
          accessorKey: 'notes',
          header: 'Notes',
          cell: ({ row }) => (
            <span
              className="block max-w-[180px] truncate text-xs text-muted-foreground"
              title={row.original.notes}
            >
              {row.original.notes || '—'}
            </span>
          ),
        },
      },
      {
        id: 'importedDate',
        def: {
          id: 'importedDate',
          accessorKey: 'importedDate',
          header: 'Imported',
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
              {formatDateTime(row.original.importedDate)}
            </span>
          ),
        },
      },
      {
        id: 'updatedDate',
        def: {
          id: 'updatedDate',
          accessorKey: 'updatedDate',
          header: () => (
            <span className="inline-flex items-center gap-1">
              Updated
              <ArrowUpDown className="h-3 w-3 opacity-60" aria-hidden="true" />
            </span>
          ),
          cell: ({ row }) => (
            <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
              {formatDateTime(row.original.updatedDate)}
            </span>
          ),
        },
      },
      {
        id: 'actions',
        def: {
          id: 'actions',
          header: 'Actions',
          cell: ({ row }) => (
            <div onClick={(e) => e.stopPropagation()}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onSelectOrder(row.original)}
                aria-label={`Inspect order ${row.original.orderId}`}
              >
                {row.original.status === 'PENDING' ||
                row.original.status === 'CONTACTING_CUSTOMER' ? (
                  <>
                    <Phone className="h-3.5 w-3.5" /> Call / Edit
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5" /> Details
                  </>
                )}
              </Button>
            </div>
          ),
        },
      },
    ];

    return allDefs
      .filter((item) => {
        if (item.id === 'actions') return true;
        if (item.id === 'customerName' || item.id === 'status') return true;
        return columnVisibility[item.id as keyof OrderColumnVisibility] !== false;
      })
      .map((item) => item.def);
  }, [columnVisibility, onChangeStatus, onCopyPhone, onSelectOrder, updatingOrderIds]);

  const table = useReactTable({
    data: orders,
    columns,
    manualPagination: true,
    pageCount: totalPages,
    getCoreRowModel: getCoreRowModel(),
  });

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-destructive-border bg-destructive-soft p-10 text-center">
        <AlertCircle className="h-8 w-8 text-destructive" />
        <p className="mt-2 text-sm font-semibold text-foreground">Unable to load orders</p>
        <p className="mt-1 max-w-md text-xs text-muted-foreground">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading && orders.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-surface p-4 shadow-soft">
        <p className="mb-3 text-xs text-muted-foreground">Loading orders...</p>
        <SkeletonLoader rows={6} />
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title="No matching orders found"
        description="Import orders from Excel or lead forms, or clear your active search and filter criteria."
        actions={
          <>
            {onImportOrders && (
              <Button size="sm" onClick={onImportOrders}>
                Import your first orders
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onResetFilters}>
              Reset Filters
            </Button>
          </>
        }
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface shadow-soft">
      <div className="max-h-[calc(100vh-280px)] min-h-[280px] overflow-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 z-20 border-b border-border bg-muted/90 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const isStickyCustomer = header.column.id === 'customerName';
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        'whitespace-nowrap',
                        headPadding,
                        isStickyCustomer &&
                          'sticky left-0 z-30 border-r border-border bg-muted/95',
                      )}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border/70">
            {table.getRowModel().rows.map((row) => {
              const tokens = statusColors[row.original.status];
              const isSelected = selectedOrderId === row.original.id;
              return (
                <tr
                  key={row.id}
                  data-status={row.original.status}
                  aria-selected={isSelected || undefined}
                  onClick={() => onSelectOrder(row.original)}
                  className={cn(
                    'group cursor-pointer transition-colors duration-150',
                    colorRowsByStatus
                      ? cn(tokens.borderLeft, isSelected ? tokens.rowSelected : tokens.row)
                      : isSelected
                        ? 'bg-muted/80 ring-1 ring-inset ring-foreground/20'
                        : 'bg-surface hover:bg-muted/60',
                  )}
                >
                  {row.getVisibleCells().map((cell) => {
                    const isStickyCustomer = cell.column.id === 'customerName';
                    return (
                      <td
                        key={cell.id}
                        className={cn(
                          'align-middle',
                          cellPadding,
                          isStickyCustomer &&
                            (colorRowsByStatus
                              ? cn(
                                  'sticky left-0 z-10 border-r border-border/70 bg-surface before:pointer-events-none before:absolute before:inset-0 before:z-0 [&>*]:relative [&>*]:z-10',
                                  tokens.borderLeft,
                                  tokens.stickyOverlay,
                                )
                              : cn(
                                  'sticky left-0 z-10 border-r border-border/70',
                                  isSelected ? 'bg-muted' : 'bg-surface group-hover:bg-muted/90',
                                )),
                        )}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
        <div className="tabular-nums">
          Showing <span className="font-semibold text-foreground">{orders.length}</span> of{' '}
          <span className="font-semibold text-foreground">{total}</span> matching{' '}
          {total === 1 ? 'order' : 'orders'} • Page{' '}
          <span className="font-semibold text-foreground">{page}</span> of{' '}
          <span className="font-semibold text-foreground">{Math.max(1, totalPages)}</span>
        </div>

        <div className="flex items-center gap-2">
          <Select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 w-24 text-xs"
          >
            {[25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
