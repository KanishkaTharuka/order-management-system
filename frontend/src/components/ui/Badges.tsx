import { HTMLAttributes } from 'react';
import {
  CALL_OUTCOME_LABELS,
  CallOutcome,
  ORDER_PRIORITY_LABELS,
  ORDER_STATUS_LABELS,
  OrderPriority,
  OrderStatus,
} from '@privateprofit/shared';
import { statusColors } from '@/components/orders/statusColors';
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

const priorityStyles: Record<OrderPriority, string> = {
  HIGH: 'border-destructive-border bg-destructive-soft text-destructive',
  MEDIUM: 'border-warning-border bg-warning-soft text-warning',
  LOW: 'border-border bg-muted text-muted-foreground',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  const tokens = statusColors[status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        tokens.badge,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', tokens.dot)} aria-hidden="true" />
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
