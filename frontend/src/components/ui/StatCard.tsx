import { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, LucideIcon } from 'lucide-react';
import { cn } from '@/utils/formatters';

interface StatCardProps {
  label: string;
  value: string | number;
  previousLabel?: string;
  changePct?: number | null;
  rawValueForNew?: number | null;
  invertGood?: boolean;
  icon?: LucideIcon;
  iconClassName?: string;
  valueClassName?: string;
  sparkline?: number[];
  onClick?: () => void;
  footer?: ReactNode;
}

function DeltaChip({
  value,
  changePct,
  invertGood = false,
}: {
  value: number | null | undefined;
  changePct: number | null | undefined;
  invertGood?: boolean;
}) {
  if (changePct === undefined) return null;
  if (changePct === null) {
    if (value !== null && value !== undefined && value > 0) {
      return (
        <span className="inline-flex items-center rounded-md border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
          new
        </span>
      );
    }
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  if (changePct === 0) {
    return <span className="tabular-nums text-xs font-medium text-muted-foreground">0%</span>;
  }

  const isUp = changePct > 0;
  const isGood = invertGood ? !isUp : isUp;
  const Arrow = isUp ? ArrowUpRight : ArrowDownRight;
  const sign = isUp ? '+' : '-';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
        isGood
          ? 'border-success-border bg-success-soft text-success'
          : 'border-destructive-border bg-destructive-soft text-destructive',
      )}
    >
      <Arrow className="h-3 w-3 shrink-0" aria-hidden="true" />
      {sign}
      {Math.abs(changePct).toFixed(1)}%
    </span>
  );
}

function MiniSparkline({ data }: { data: number[] }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const width = 64;
  const height = 22;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 text-brand opacity-85"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function StatCard({
  label,
  value,
  previousLabel,
  changePct,
  rawValueForNew,
  invertGood = false,
  icon: Icon,
  iconClassName,
  valueClassName,
  sparkline,
  onClick,
  footer,
}: StatCardProps) {
  const content = (
    <div
      className={cn(
        'flex h-full flex-col justify-between rounded-xl border border-border bg-surface p-4 text-left shadow-soft transition-colors duration-150',
        onClick &&
          'cursor-pointer hover:border-brand-border hover:bg-elevated focus-visible:outline-none',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {Icon && <Icon className={cn('h-4 w-4 shrink-0 text-muted-foreground', iconClassName)} />}
      </div>

      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span
          className={cn(
            'truncate text-xl font-semibold tracking-tight text-foreground tabular-nums',
            valueClassName,
          )}
        >
          {value}
        </span>
        <DeltaChip value={rawValueForNew} changePct={changePct} invertGood={invertGood} />
      </div>

      {(previousLabel || (sparkline && sparkline.length >= 2)) && (
        <div className="mt-2 flex items-center justify-between gap-2">
          {previousLabel ? (
            <span className="text-[11px] text-muted-foreground tabular-nums">{previousLabel}</span>
          ) : (
            <span />
          )}
          {sparkline && sparkline.length >= 2 && <MiniSparkline data={sparkline} />}
        </div>
      )}
      {footer}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="h-full w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      >
        {content}
      </button>
    );
  }

  return content;
}
