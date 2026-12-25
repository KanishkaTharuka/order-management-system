import { ReactNode } from 'react';
import { cn } from '@/utils/formatters';

interface PageShellProps {
  children: ReactNode;
  className?: string;
}

export function PageShell({ children, className }: PageShellProps) {
  return <div className={cn('space-y-5', className)}>{children}</div>;
}
