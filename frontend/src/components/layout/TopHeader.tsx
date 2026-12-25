import { ChevronDown, Info, Lock, RefreshCw, Settings } from 'lucide-react';
import { APP_NAME } from '@toms/shared';
import { Button } from '@/components/ui/Button';
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn, formatDateTime } from '@/utils/formatters';

interface TopHeaderProps {
  title: string;
  subtitle: string;
  companyName?: string;
  companyLogoUrl?: string | null;
  backendConnected: boolean;
  dbConnected: boolean;
  isRefreshing: boolean;
  lastSyncedAt: string;
  onRefresh: () => void;
  onLockApp: () => void;
  onOpenSettings?: () => void;
  onOpenAbout?: () => void;
}

export function TopHeader({
  title,
  subtitle,
  companyName,
  companyLogoUrl,
  backendConnected,
  dbConnected,
  isRefreshing,
  lastSyncedAt,
  onRefresh,
  onLockApp,
  onOpenSettings,
  onOpenAbout,
}: TopHeaderProps) {
  const trimmedCompany = companyName?.trim() || APP_NAME;
  const allHealthy = backendConnected && dbConnected;

  const statusSummary = `API: ${backendConnected ? 'Online' : 'Offline'} • DB: ${
    dbConnected ? 'Ready' : 'Unavailable'
  } • Synced ${formatDateTime(lastSyncedAt)}`;

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface/95 px-5 backdrop-blur-sm lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            <Tooltip content={statusSummary} side="bottom">
              <span
                tabIndex={0}
                aria-label={statusSummary}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    allHealthy
                      ? 'bg-emerald-500'
                      : !backendConnected
                        ? 'bg-destructive'
                        : 'bg-amber-500',
                  )}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">
                  {allHealthy ? 'Online' : !backendConnected ? 'API Offline' : 'DB Issue'}
                </span>
              </span>
            </Tooltip>
          </div>
          <p className="hidden truncate text-xs text-muted-foreground md:block">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh orders"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onLockApp}
          aria-label="Lock application"
        >
          <Lock className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Lock</span>
        </Button>

        <ThemeToggle compact />

        <Dropdown
          align="right"
          menuClassName="min-w-[200px]"
          trigger={
            <button
              type="button"
              aria-label="Company menu"
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {companyLogoUrl ? (
                <img
                  src={companyLogoUrl}
                  alt={trimmedCompany}
                  className="h-5 w-5 rounded object-cover"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded bg-brand text-[10px] font-bold text-brand-foreground">
                  {trimmedCompany.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="hidden max-w-[120px] truncate lg:inline">{trimmedCompany}</span>
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          }
        >
          {(close) => (
            <>
              <div className="px-2.5 py-1.5">
                <p className="truncate text-xs font-semibold text-foreground">{trimmedCompany}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  Synced {formatDateTime(lastSyncedAt)}
                </p>
              </div>
              <DropdownSeparator />
              {onOpenSettings && (
                <DropdownItem
                  onClick={() => {
                    onOpenSettings();
                    close();
                  }}
                >
                  <Settings className="h-3.5 w-3.5 text-muted-foreground" />
                  Settings
                </DropdownItem>
              )}
              {onOpenAbout && (
                <DropdownItem
                  onClick={() => {
                    onOpenAbout();
                    close();
                  }}
                >
                  <Info className="h-3.5 w-3.5 text-muted-foreground" />
                  About &amp; Support
                </DropdownItem>
              )}
              <DropdownSeparator />
              <DropdownItem
                onClick={() => {
                  onLockApp();
                  close();
                }}
              >
                <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                Lock Workspace
              </DropdownItem>
            </>
          )}
        </Dropdown>
      </div>
    </header>
  );
}
