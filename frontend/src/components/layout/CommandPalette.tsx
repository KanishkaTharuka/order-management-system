import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  CheckCircle2,
  Clock,
  Command,
  Download,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  ListOrdered,
  Lock,
  MapPin,
  Megaphone,
  Package,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Truck,
  XCircle,
} from 'lucide-react';
import { NavSectionId } from '@/components/layout/Sidebar';
import { cn } from '@/utils/formatters';

export interface CommandActionItem {
  id: string;
  label: string;
  group: 'Navigation' | 'Quick Actions';
  keywords?: string;
  icon: typeof LayoutDashboard;
  shortcut?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: NavSectionId) => void;
  onCreateOrder: () => void;
  onRefresh: () => void;
  onLockApp: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onCreateOrder,
  onRefresh,
  onLockApp,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items: CommandActionItem[] = useMemo(
    () => [
      {
        id: 'act-new-order',
        label: 'Create Manual Order',
        group: 'Quick Actions',
        keywords: 'add new order manual',
        icon: Plus,
        onSelect: onCreateOrder,
      },
      {
        id: 'act-refresh',
        label: 'Refresh Workspace Data',
        group: 'Quick Actions',
        keywords: 'sync reload refresh',
        icon: RefreshCw,
        onSelect: onRefresh,
      },
      {
        id: 'act-lock',
        label: 'Lock Workspace',
        group: 'Quick Actions',
        keywords: 'pin security lock',
        icon: Lock,
        onSelect: onLockApp,
      },
      {
        id: 'nav-dashboard',
        label: 'Dashboard',
        group: 'Navigation',
        keywords: 'home overview kpi analytics',
        icon: LayoutDashboard,
        onSelect: () => onNavigate('dashboard'),
      },
      {
        id: 'nav-all-orders',
        label: 'All Orders',
        group: 'Navigation',
        keywords: 'orders table list',
        icon: ListOrdered,
        onSelect: () => onNavigate('all-orders'),
      },
      {
        id: 'nav-pending',
        label: 'Pending Orders',
        group: 'Navigation',
        icon: Clock,
        onSelect: () => onNavigate('pending'),
      },
      {
        id: 'nav-contacting',
        label: 'Contacting Customer',
        group: 'Navigation',
        icon: PhoneCall,
        onSelect: () => onNavigate('contacting'),
      },
      {
        id: 'nav-confirmed',
        label: 'Confirmed Orders',
        group: 'Navigation',
        icon: CheckCircle2,
        onSelect: () => onNavigate('confirmed'),
      },
      {
        id: 'nav-dispatched',
        label: 'Dispatched Orders',
        group: 'Navigation',
        icon: Truck,
        onSelect: () => onNavigate('dispatched'),
      },
      {
        id: 'nav-returned',
        label: 'Returned Orders',
        group: 'Navigation',
        icon: RotateCcw,
        onSelect: () => onNavigate('returned'),
      },
      {
        id: 'nav-cancelled',
        label: 'Cancelled Orders',
        group: 'Navigation',
        icon: XCircle,
        onSelect: () => onNavigate('cancelled'),
      },
      {
        id: 'nav-import',
        label: 'Import Orders',
        group: 'Navigation',
        keywords: 'excel csv numbers upload',
        icon: FileSpreadsheet,
        onSelect: () => onNavigate('import'),
      },
      {
        id: 'nav-import-history',
        label: 'Import History',
        group: 'Navigation',
        keywords: 'batches logs',
        icon: History,
        onSelect: () => onNavigate('import-history'),
      },
      {
        id: 'nav-export',
        label: 'Export Orders',
        group: 'Navigation',
        keywords: 'excel download batch',
        icon: Download,
        onSelect: () => onNavigate('export'),
      },
      {
        id: 'nav-income',
        label: 'Finance — Income',
        group: 'Navigation',
        icon: ArrowUpCircle,
        onSelect: () => onNavigate('income'),
      },
      {
        id: 'nav-expenses',
        label: 'Finance — Expenses',
        group: 'Navigation',
        icon: ArrowDownCircle,
        onSelect: () => onNavigate('expenses'),
      },
      {
        id: 'nav-advertising',
        label: 'Finance — Advertising',
        group: 'Navigation',
        keywords: 'ads campaign budget',
        icon: Megaphone,
        onSelect: () => onNavigate('advertising'),
      },
      {
        id: 'nav-products',
        label: 'Inventory — Products',
        group: 'Navigation',
        keywords: 'catalog stock price',
        icon: Package,
        onSelect: () => onNavigate('products'),
      },
      {
        id: 'nav-suppliers',
        label: 'Inventory — Suppliers',
        group: 'Navigation',
        icon: Truck,
        onSelect: () => onNavigate('suppliers'),
      },
      {
        id: 'nav-purchases',
        label: 'Inventory — Stock Purchases',
        group: 'Navigation',
        icon: ShoppingBag,
        onSelect: () => onNavigate('purchases'),
      },
      {
        id: 'nav-reports',
        label: 'Reports',
        group: 'Navigation',
        keywords: 'profit margin loss valuation csv',
        icon: BarChart3,
        onSelect: () => onNavigate('reports'),
      },
      {
        id: 'nav-finance-settings',
        label: 'Finance Defaults',
        group: 'Navigation',
        keywords: 'packaging shipping courier',
        icon: SlidersHorizontal,
        onSelect: () => onNavigate('finance-settings'),
      },
      {
        id: 'nav-locations',
        label: 'Locations',
        group: 'Navigation',
        keywords: 'province district city',
        icon: MapPin,
        onSelect: () => onNavigate('locations'),
      },
      {
        id: 'nav-settings',
        label: 'Settings',
        group: 'Navigation',
        keywords: 'profile backup pin theme about',
        icon: Settings,
        onSelect: () => onNavigate('settings'),
      },
    ],
    [onCreateOrder, onLockApp, onNavigate, onRefresh],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.keywords && item.keywords.toLowerCase().includes(q)),
    );
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, filtered, onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-[12vh] px-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-surface text-foreground shadow-popover">
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to a screen or run an action..."
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-block">
            ESC
          </kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-muted-foreground">
              No matching screens or actions found.
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-13 transition-colors',
                        active
                          ? 'bg-brand-soft text-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={cn('h-4 w-4 shrink-0', active ? 'text-brand' : 'text-muted-foreground')}
                        />
                        <span className="font-medium text-foreground">{item.label}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground">{item.group}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <Command className="h-3 w-3" />
            <span>PrivateProfit Command Palette</span>
          </span>
          <span>↑↓ navigate · ↵ select</span>
        </div>
      </div>
    </div>
  );
}
