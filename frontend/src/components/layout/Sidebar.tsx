import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  ListOrdered,
  MapPin,
  Megaphone,
  Package,
  PhoneCall,
  RotateCcw,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  XCircle,
} from 'lucide-react';
import { APP_NAME, OrderListCounts } from '@toms/shared';
import kanibizLogo from '../../../../assets/kanibiz-logo.png';
import { cn } from '@/utils/formatters';

export type NavSectionId =
  | 'dashboard'
  | 'import'
  | 'all-orders'
  | 'pending'
  | 'contacting'
  | 'confirmed'
  | 'dispatched'
  | 'returned'
  | 'cancelled'
  | 'products'
  | 'suppliers'
  | 'purchases'
  | 'income'
  | 'expenses'
  | 'advertising'
  | 'reports'
  | 'finance-settings'
  | 'locations'
  | 'export'
  | 'import-history'
  | 'settings';

export type NavCounts = OrderListCounts;

interface SidebarProps {
  activeSection: NavSectionId;
  onSelect: (id: NavSectionId) => void;
  counts: NavCounts;
  dbConnected: boolean;
  companyName?: string;
  companyLogoUrl?: string | null;
  onOpenAbout?: () => void;
}

interface NavItem {
  id: NavSectionId;
  label: string;
  icon: typeof LayoutDashboard;
  badgeKey?: keyof NavCounts;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'import', label: 'Import Orders', icon: FileSpreadsheet },
      { id: 'export', label: 'Export Excel', icon: Download },
    ],
  },
  {
    title: 'Order Workflow',
    items: [
      { id: 'all-orders', label: 'All Orders', icon: ListOrdered, badgeKey: 'all' },
      { id: 'pending', label: 'Pending Orders', icon: Clock, badgeKey: 'pending' },
      { id: 'contacting', label: 'Contacting Customer', icon: PhoneCall, badgeKey: 'contacting' },
      { id: 'confirmed', label: 'Confirmed Orders', icon: CheckCircle2, badgeKey: 'confirmed' },
      { id: 'dispatched', label: 'Dispatched Orders', icon: Truck, badgeKey: 'dispatched' },
      { id: 'returned', label: 'Returned Orders', icon: RotateCcw, badgeKey: 'returned' },
      { id: 'cancelled', label: 'Cancelled Orders', icon: XCircle, badgeKey: 'cancelled' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { id: 'income', label: 'Income', icon: ArrowUpCircle },
      { id: 'expenses', label: 'Expenses', icon: ArrowDownCircle },
      { id: 'advertising', label: 'Advertising', icon: Megaphone },
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      { id: 'suppliers', label: 'Suppliers', icon: Truck },
      { id: 'purchases', label: 'Stock Purchases', icon: ShoppingBag },
      { id: 'finance-settings', label: 'Finance Settings', icon: SlidersHorizontal },
    ],
  },
  {
    title: 'Administration',
    items: [
      { id: 'products', label: 'Products', icon: Package },
      { id: 'locations', label: 'Locations', icon: MapPin },
      { id: 'import-history', label: 'Import History', icon: History },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar({
  activeSection,
  onSelect,
  counts,
  dbConnected,
  companyName,
  companyLogoUrl,
  onOpenAbout,
}: SidebarProps) {
  const displayName = companyName?.trim() || APP_NAME;
  const fallbackLetter = displayName.charAt(0).toUpperCase() || 'P';

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
        {companyLogoUrl ? (
          <img
            src={companyLogoUrl}
            alt={displayName}
            className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
          />
        ) : (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
            {fallbackLetter}
          </div>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{displayName}</p>
          <p className="truncate text-xs text-slate-500">{APP_NAME}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {group.title}
            </p>
            <ul className="mt-1.5 space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                const count = item.badgeKey ? counts[item.badgeKey] : null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(item.id)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900',
                      )}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon
                          className={cn(
                            'h-4 w-4 shrink-0',
                            isActive ? 'text-blue-600' : 'text-slate-400',
                          )}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {count !== null && (
                        <span
                          className={cn(
                            'ml-2 rounded-full px-2 py-0.5 text-xs font-semibold',
                            isActive
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-600',
                          )}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-2.5 border-t border-slate-200 p-4">
        <div
          className={cn(
            'rounded-lg border px-3 py-2 text-xs',
            dbConnected
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900',
          )}
        >
          <p className="font-semibold">
            {dbConnected ? 'Database Ready' : 'Database Unavailable'}
          </p>
          <p className="mt-0.5 text-[11px] opacity-90">
            {dbConnected
              ? 'Local database initialized.'
              : 'Local database is not ready.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenAbout?.()}
          className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
        >
          <img src={kanibizLogo} alt="KaniBiz" className="h-4 w-4 rounded object-cover" />
          <span>Powered by KaniBiz</span>
        </button>
      </div>
    </aside>
  );
}
