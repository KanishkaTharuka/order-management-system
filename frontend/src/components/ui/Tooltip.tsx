import { ReactNode } from 'react';
import { cn } from '@/utils/formatters';

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'right';
  className?: string;
}

export function Tooltip({ content, children, side = 'bottom', className }: TooltipProps) {
  const positionClass =
    side === 'right'
      ? 'left-full top-1/2 ml-2 -translate-y-1/2'
      : side === 'bottom'
        ? 'left-1/2 top-full mt-1.5 -translate-x-1/2'
        : 'left-1/2 bottom-full mb-1.5 -translate-x-1/2';

  return (
    <span className={cn('group relative inline-flex items-center', className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-border bg-elevated px-2.5 py-1 text-[11px] font-medium text-foreground opacity-0 shadow-popover transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100',
          positionClass,
        )}
      >
        {content}
      </span>
    </span>
  );
}
