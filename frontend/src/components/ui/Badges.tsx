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
  success: 'border-success-border bg-success-soft text-success',
  warning: 'border-warning-border bg-warning-soft text-warning',
  danger: 'border-destructive-border bg-destructive-soft text-destructive',
  info: 'border-info-border bg-info-soft text-info',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

export function Badge({ variant = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}

const statusStyles: Record<OrderStatus, string> = {
  PENDING: 'border-warning-border bg-warning-soft text-warning',
  CONTACTING_CUSTOMER: 'border-info-border bg-info-soft text-info',
  CONFIRMED: 'border-success-border bg-success-soft text-success',
  DISPATCHED:
    'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/50 dark:text-indigo-300',
  RETURNED:
    'border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-800/60 dark:bg-orange-950/50 dark:text-orange-300',
  CANCELLED: 'border-destructive-border bg-destructive-soft text-destructive',
};

const statusDotColors: Record<OrderStatus, string> = {
  PENDING: 'bg-warning',
  CONTACTING_CUSTOMER: 'bg-info',
  CONFIRMED: 'bg-success',
  DISPATCHED: 'bg-indigo-500 dark:bg-indigo-400',
  RETURNED: 'bg-orange-500 dark:bg-orange-400',
  CANCELLED: 'bg-destructive',
};

const priorityStyles: Record<OrderPriority, string> = {
  HIGH: 'border-destructive-border bg-destructive-soft text-destructive',
  MEDIUM: 'border-warning-border bg-warning-soft text-warning',
  LOW: 'border-border bg-muted text-muted-foreground',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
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
    <span className="inline-flex items-center rounded-md border border-destructive-border bg-destructive-soft px-2 py-0.5 text-[11px] font-semibold text-destructive whitespace-nowrap">
      Return Loss (Damaged)
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md border border-success-border bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success whitespace-nowrap">
      Resellable Return
    </span>
  );
}
