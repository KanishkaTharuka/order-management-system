import { HTMLAttributes } from 'react';
import { cn } from '@/utils/formatters';

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-muted', className)}
      aria-hidden="true"
      {...props}
    />
  );
}
