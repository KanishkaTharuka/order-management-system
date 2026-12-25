import { Calendar } from 'lucide-react';
import { cn } from '@/utils/formatters';
import { Input } from './FormControls';

export interface DateRangePresetOption<T extends string = string> {
  value: T;
  label: string;
}

interface DateRangePickerProps<T extends string = string> {
  preset: T;
  presets: DateRangePresetOption<T>[];
  onPresetChange: (value: T) => void;
  from: string;
  to: string;
  onFromChange: (val: string) => void;
  onToChange: (val: string) => void;
  customPresetValue?: T;
  className?: string;
}

export function DateRangePicker<T extends string = string>({
  preset,
  presets,
  onPresetChange,
  from,
  to,
  onFromChange,
  onToChange,
  customPresetValue,
  className,
}: DateRangePickerProps<T>) {
  const showCustomInputs = customPresetValue ? preset === customPresetValue : false;

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <div
        role="group"
        aria-label="Date range"
        className="inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-border bg-muted p-0.5"
      >
        {presets.map((p) => {
          const active = preset === p.value;
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => onPresetChange(p.value)}
              aria-pressed={active}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-surface text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {showCustomInputs && (
        <div className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <Input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => onFromChange(e.target.value)}
            className="h-8 w-[134px] text-xs tabular-nums"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => onToChange(e.target.value)}
            className="h-8 w-[134px] text-xs tabular-nums"
          />
        </div>
      )}
    </div>
  );
}
