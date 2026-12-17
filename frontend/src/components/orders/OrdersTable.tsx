import { useMemo } from 'react';
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertCircle,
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
} from '@toms/shared';
import { CallOutcomeBadge, ReturnConditionBadge } from '@/components/ui/Badges';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/FormControls';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';

const ROW_STATUS_CLASSES: Record<OrderStatus, string> = {
  PENDING: 'bg-amber-50/70 hover:bg-amber-100/70',
  CONTACTING_CUSTOMER: 'bg-blue-50/70 hover:bg-blue-100/70',
  CONFIRMED: 'bg-emerald-50/70 hover:bg-emerald-100/70',
  DISPATCHED: 'bg-indigo-50/70 hover:bg-indigo-100/70',
  RETURNED: 'bg-orange-50/70 hover:bg-orange-100/70',
  CANCELLED: 'bg-rose-50/70 hover:bg-rose-100/70',
};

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
}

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
}: OrdersTableProps) {
  const columns = useMemo<ColumnDef<OrderRecord>[]>(
    () => [
      {
        accessorKey: 'orderId',
        header: 'Order ID',
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-slate-800">
            {row.original.orderId}
          </span>
        ),
      },
      {
        accessorKey: 'customerName',
        header: 'Customer',
        cell: ({ row }) => (
          <div className="min-w-[140px]">
            <p className="font-medium text-slate-900">{row.original.customerName}</p>
            <p className="max-w-[190px] truncate text-xs text-slate-500" title={row.original.address}>
              {row.original.address}
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'phoneNumber',
        header: 'Phone',
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-medium text-slate-800">
              {row.original.phoneNumber}
            </span>
            <button
              type="button"
              onClick={() => onCopyPhone(row.original.phoneNumber)}
              title="Copy phone number"
              aria-label={`Copy phone ${row.original.phoneNumber}`}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        ),
      },
      {
        id: 'location',
        header: 'District / City',
        cell: ({ row }) => (
          <div className="min-w-[110px]">
            <p className="text-xs font-medium text-slate-800">{row.original.district}</p>
            <p className="text-xs text-slate-500">{row.original.city}</p>
          </div>
        ),
      },
      {
        accessorKey: 'product',
        header: 'Product & Amount',
        cell: ({ row }) => (
          <div className="min-w-[150px]">
            <p className="text-xs font-medium text-slate-900">
              {row.original.product} (×{row.original.quantity})
            </p>
            <p className="text-xs font-semibold text-slate-700">
              {formatCurrencyLKR(row.original.orderAmount)}
            </p>
            {row.original.status === 'RETURNED' && row.original.returnCondition && (
              <div className="mt-1">
                <ReturnConditionBadge condition={row.original.returnCondition} />
              </div>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => (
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
        ),
      },
      {
        accessorKey: 'callOutcome',
        header: 'Call Outcome',
        cell: ({ row }) => <CallOutcomeBadge outcome={row.original.callOutcome} />,
      },
      {
        accessorKey: 'updatedDate',
        header: 'Updated',
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-slate-500">
            {formatDateTime(row.original.updatedDate)}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onSelectOrder(row.original)}
            aria-label={`Inspect order ${row.original.orderId}`}
          >
            {row.original.status === 'PENDING' || row.original.status === 'CONTACTING_CUSTOMER' ? (
              <>
                <Phone className="h-3.5 w-3.5" /> Call / Edit
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" /> Details
              </>
            )}
          </Button>
        ),
      },
    ],
    [onChangeStatus, onCopyPhone, onSelectOrder, updatingOrderIds],
  );

  const table = useReactTable({
    data: orders,
    columns,
    manualPagination: true,
    pageCount: totalPages,
    getCoreRowModel: getCoreRowModel(),
  });

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50 p-10 text-center">
        <AlertCircle className="h-8 w-8 text-red-600" />
        <p className="mt-2 text-sm font-semibold text-red-900">Unable to load orders</p>
        <p className="mt-1 max-w-md text-xs text-red-700">{error}</p>
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading && orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-12 text-center">
        <Loader2 className="h-7 w-7 animate-spin text-blue-600" />
        <p className="mt-2 text-sm text-slate-600">Loading orders...</p>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-12 text-center">
        <Inbox className="h-9 w-9 text-slate-400" />
        <p className="mt-2 text-sm font-semibold text-slate-800">No matching orders found</p>
        <p className="mt-1 text-xs text-slate-500">
          Import orders from Excel or lead forms, or clear your active search and filter criteria.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {onImportOrders && (
            <Button size="sm" onClick={onImportOrders}>
              Import your first orders
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={onResetFilters}>
            Reset Filters
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-600">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="whitespace-nowrap px-4 py-3">
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-100">
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className={ROW_STATUS_CLASSES[row.original.status] ?? 'hover:bg-slate-50/80'}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-4 py-3 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <div>
          Showing <span className="font-semibold text-slate-900">{orders.length}</span> of{' '}
          <span className="font-semibold text-slate-900">{total}</span> matching{' '}
          {total === 1 ? 'order' : 'orders'} • Page{' '}
          <span className="font-semibold text-slate-900">{page}</span> of{' '}
          <span className="font-semibold text-slate-900">{Math.max(1, totalPages)}</span>
        </div>

        <div className="flex items-center gap-2">
          <Select
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 w-24 text-xs"
          >
            {[10, 25, 50].map((size) => (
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
