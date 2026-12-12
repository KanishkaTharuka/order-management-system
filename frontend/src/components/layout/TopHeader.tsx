import { Lock, RefreshCw, Server, Wifi } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/utils/formatters';

interface TopHeaderProps {
  title: string;
  subtitle: string;
  backendConnected: boolean;
  atlasConnected: boolean;
  isRefreshing: boolean;
  lastSyncedAt: string;
  onRefresh: () => void;
  onLockApp: () => void;
}

export function TopHeader({
  title,
  subtitle,
  backendConnected,
  atlasConnected,
  isRefreshing,
  lastSyncedAt,
  onRefresh,
  onLockApp,
}: TopHeaderProps) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-6">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-bold text-slate-900">{title}</h1>
        <p className="truncate text-xs text-slate-500">{subtitle}</p>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs lg:flex">
          <Server className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-slate-600">API:</span>
          <span className={backendConnected ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'}>
            {backendConnected ? 'Online' : 'Offline'}
          </span>
          <span className="text-slate-300">|</span>
          <Wifi className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-slate-600">Atlas:</span>
          <span className={atlasConnected ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
            {atlasConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>

        <span className="hidden text-xs text-slate-500 xl:inline">
          Synced {formatDateTime(lastSyncedAt)}
        </span>

        <Button
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={isRefreshing}
          aria-label="Refresh orders"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          Refresh
        </Button>

        <Button variant="secondary" size="sm" onClick={onLockApp} aria-label="Lock application">
          <Lock className="h-3.5 w-3.5" />
          Lock
        </Button>
      </div>
    </header>
  );
}
