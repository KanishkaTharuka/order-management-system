import { Lock, RefreshCw, Server, Wifi } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatDateTime } from '@/utils/formatters';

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
}: TopHeaderProps) {
  const trimmedCompany = companyName?.trim();
  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-gray-200 bg-white px-6">
      <div className="flex min-w-0 items-center gap-3">
        {companyLogoUrl && (
          <img
            src={companyLogoUrl}
            alt={trimmedCompany || 'Company logo'}
            className="h-8 w-8 shrink-0 rounded-md border border-gray-200 object-cover"
          />
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-bold text-gray-900">{title}</h1>
            {trimmedCompany && (
              <span className="hidden rounded-md bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary sm:inline">
                {trimmedCompany}
              </span>
            )}
          </div>
          <p className="truncate text-xs text-gray-500">{subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="hidden items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs lg:flex">
          <Server className="h-3.5 w-3.5 text-gray-500" />
          <span className="text-gray-600">API:</span>
          <span className={backendConnected ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'}>
            {backendConnected ? 'Online' : 'Offline'}
          </span>
          <span className="text-gray-300">|</span>
          <Wifi className="h-3.5 w-3.5 text-gray-500" />
          <span className="text-gray-600">DB:</span>
          <span className={dbConnected ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
            {dbConnected ? 'Ready' : 'Unavailable'}
          </span>
        </div>

        <span className="hidden text-xs text-gray-500 xl:inline">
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
