import {
  CALL_OUTCOME_LABELS,
  CallOutcome,
  ORDER_PRIORITY_LABELS,
  ORDER_STATUS_LABELS,
  OrderPriority,
  OrderStatus,
} from '@toms/shared';
import { cn } from '@/utils/formatters';

const statusStyles: Record<OrderStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  CONTACTING_CUSTOMER: 'bg-blue-50 text-blue-800 border-blue-200',
  CONFIRMED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  DISPATCHED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  RETURNED: 'bg-orange-50 text-orange-800 border-orange-200',
  CANCELLED: 'bg-rose-50 text-rose-800 border-rose-200',
};

const priorityStyles: Record<OrderPriority, string> = {
  HIGH: 'bg-red-100 text-red-800 border-red-200',
  MEDIUM: 'bg-amber-100 text-amber-800 border-amber-200',
  LOW: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        statusStyles[status],
      )}
    >
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        priorityStyles[priority],
      )}
    >
      {ORDER_PRIORITY_LABELS[priority]}
    </span>
  );
}

export function CallOutcomeBadge({ outcome }: { outcome: CallOutcome }) {
  return (
    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap">
      {CALL_OUTCOME_LABELS[outcome]}
    </span>
  );
}

export function ReturnConditionBadge({ condition }: { condition: 'RESELLABLE' | 'DAMAGED' }) {
  return condition === 'DAMAGED' ? (
    <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 whitespace-nowrap">
      Return Loss (Damaged)
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
      Resellable Return
    </span>
  );
}
