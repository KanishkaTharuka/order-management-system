import { ReactNode } from 'react';
import { cn } from '@/utils/formatters';

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom';
  className?: string;
}

export function Tooltip({ content, children, side = 'bottom', className }: TooltipProps) {
  return (
    <span className={cn('group relative inline-flex items-center', className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-elevated px-2.5 py-1 text-[11px] font-medium text-foreground opacity-0 shadow-popover transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100',
          side === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5',
        )}
      >
        {content}
      </span>
    </span>
  );
}
