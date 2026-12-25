import { HTMLAttributes } from 'react';
import {
  CALL_OUTCOME_LABELS,
  CallOutcome,
  ORDER_PRIORITY_LABELS,
  ORDER_STATUS_LABELS,
  OrderPriority,
  OrderStatus,
} from '@toms/shared';
import { cn } from '@/utils/formatters';

export type BadgeVariant = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

const badgeVariants: Record<BadgeVariant, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  brand: 'border-brand-border bg-brand-soft text-brand',
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300',
  warning:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300',
  danger:
    'border-red-200 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-300',
  info: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ variant = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

const statusStyles: Record<OrderStatus, string> = {
  PENDING:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
  CONTACTING_CUSTOMER:
    'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
  CONFIRMED:
    'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  DISPATCHED:
    'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
  RETURNED:
    'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60',
  CANCELLED:
    'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
};

const statusDotColors: Record<OrderStatus, string> = {
  PENDING: 'bg-amber-500',
  CONTACTING_CUSTOMER: 'bg-blue-500',
  CONFIRMED: 'bg-emerald-500',
  DISPATCHED: 'bg-indigo-500',
  RETURNED: 'bg-orange-500',
  CANCELLED: 'bg-rose-500',
};

const priorityStyles: Record<OrderPriority, string> = {
  HIGH: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60',
  MEDIUM:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
  LOW: 'bg-muted text-muted-foreground border-border',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        statusStyles[status],
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', statusDotColors[status])} aria-hidden="true" />
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: OrderPriority }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        priorityStyles[priority],
      )}
    >
      {ORDER_PRIORITY_LABELS[priority]}
    </span>
  );
}

export function CallOutcomeBadge({ outcome }: { outcome: CallOutcome }) {
  return (
    <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground whitespace-nowrap">
      {CALL_OUTCOME_LABELS[outcome]}
    </span>
  );
}

export function ReturnConditionBadge({ condition }: { condition: 'RESELLABLE' | 'DAMAGED' }) {
  return condition === 'DAMAGED' ? (
    <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 whitespace-nowrap dark:border-red-800/60 dark:bg-red-950/50 dark:text-red-300">
      Return Loss (Damaged)
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
      Resellable Return
    </span>
  );
}
