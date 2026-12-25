import { Monitor, Moon, Sun } from 'lucide-react';
import { ThemeMode, useTheme } from '@/hooks/useTheme';
import { cn } from '@/utils/formatters';
import { Dropdown, DropdownItem } from './Dropdown';
import { Button } from './Button';

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: 'light', label: 'Light', icon: Sun },
  { mode: 'dark', label: 'Dark', icon: Moon },
  { mode: 'system', label: 'System', icon: Monitor },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { mode, resolvedTheme, setMode } = useTheme();
  const ActiveIcon = resolvedTheme === 'dark' ? Moon : Sun;

  if (!compact) {
    return (
      <div
        role="group"
        aria-label="Theme mode"
        className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted p-0.5"
      >
        {THEME_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.mode;
          return (
            <button
              key={opt.mode}
              type="button"
              onClick={() => setMode(opt.mode)}
              aria-pressed={active}
              aria-label={`Theme: ${opt.label}`}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                active
                  ? 'bg-surface text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <Dropdown
      align="right"
      menuClassName="min-w-[140px]"
      trigger={
        <Button
          variant="outline"
          size="icon"
          aria-label={`Toggle theme (current: ${mode})`}
          title={`Theme: ${mode}`}
        >
          <ActiveIcon className="h-4 w-4" />
        </Button>
      }
    >
      {(close) =>
        THEME_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          return (
            <DropdownItem
              key={opt.mode}
              active={mode === opt.mode}
              onClick={() => {
                setMode(opt.mode);
                close();
              }}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{opt.label}</span>
            </DropdownItem>
          );
        })
      }
    </Dropdown>
  );
}
