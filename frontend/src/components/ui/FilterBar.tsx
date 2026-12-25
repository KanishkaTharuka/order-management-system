import { ReactNode } from 'react';
import { cn } from '@/utils/formatters';

interface FilterBarProps {
  children: ReactNode;
  className?: string;
}

export function FilterBar({ children, className }: FilterBarProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-soft',
        className,
      )}
    >
      {children}
    </div>
  );
}
