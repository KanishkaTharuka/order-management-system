import { useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  ListOrdered,
  Megaphone,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneCall,
  RotateCcw,
  Settings,
  ShoppingBag,
  Truck,
  Wallet,
  Warehouse,
  XCircle,
} from 'lucide-react';
import { APP_NAME, OrderListCounts } from '@privateprofit/shared';
import kanibizLogo from '../../../../assets/kanibiz-logo.png';
import { Tooltip } from '@/components/ui/Tooltip';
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
  matchSections?: NavSectionId[];
}

interface NavGroup {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  collapsible?: boolean;
  items: NavItem[];
}

const SIDEBAR_COLLAPSED_KEY = 'privateprofit_sidebar_collapsed';
const NARROW_BREAKPOINT_PX = 1152;

const NAV_STRUCTURE: NavGroup[] = [
  {
    id: 'core',
    label: 'Workspace',
    icon: LayoutDashboard,
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      {
        id: 'import',
        label: 'Import Orders',
        icon: FileSpreadsheet,
        matchSections: ['import', 'import-history'],
      },
      { id: 'export', label: 'Export Orders', icon: Download },
    ],
  },
  {
    id: 'orders',
    label: 'Orders',
    icon: ListOrdered,
    collapsible: true,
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
    id: 'finance',
    label: 'Finance',
    icon: Wallet,
    collapsible: true,
    items: [
      { id: 'income', label: 'Income', icon: ArrowUpCircle },
      { id: 'expenses', label: 'Expenses', icon: ArrowDownCircle },
      { id: 'advertising', label: 'Advertising', icon: Megaphone },
    ],
  },
  {
    id: 'inventory',
    label: 'Inventory',
    icon: Warehouse,
    collapsible: true,
    items: [
      { id: 'products', label: 'Products', icon: Package },
      { id: 'suppliers', label: 'Suppliers', icon: Truck },
      { id: 'purchases', label: 'Stock Purchases', icon: ShoppingBag },
    ],
  },
  {
    id: 'analytics-system',
    label: 'Analytics & System',
    icon: BarChart3,
    items: [
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      {
        id: 'settings',
        label: 'Settings',
        icon: Settings,
        matchSections: ['settings', 'finance-settings', 'locations'],
      },
    ],
  },
];

function readStoredCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function Sidebar({
  activeSection,
  onSelect,
  counts,
  companyName,
  companyLogoUrl,
  onOpenAbout,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < NARROW_BREAKPOINT_PX) {
      return true;
    }
    return readStoredCollapsed();
  });

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    orders: true,
    finance: true,
    inventory: true,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      if (window.innerWidth < NARROW_BREAKPOINT_PX) {
        setCollapsed(true);
      } else {
        setCollapsed(readStoredCollapsed());
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const displayName = companyName?.trim() || APP_NAME;
  const fallbackLetter = displayName.charAt(0).toUpperCase() || 'P';

  return (
    <aside
      aria-label="Sidebar"
      className={cn(
        'flex shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-150',
        collapsed ? 'w-[68px]' : 'w-[248px]',
      )}
    >
      {/* Top logo / company */}
      <div
        className={cn(
          'flex h-14 items-center border-b border-border',
          collapsed ? 'justify-center px-2' : 'justify-between px-4',
        )}
      >
        <div className={cn('flex min-w-0 items-center gap-2.5', collapsed && 'justify-center')}>
          {companyLogoUrl ? (
            <img
              src={companyLogoUrl}
              alt={displayName}
              className="h-8 w-8 shrink-0 rounded-lg border border-border object-cover"
            />
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-bold text-brand-foreground">
              {fallbackLetter}
            </div>
          )}
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-13 font-semibold tracking-tight text-foreground">
                {displayName}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">{APP_NAME}</p>
            </div>
          )}
        </div>

        {!collapsed && (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav
        className={cn(
          'flex-1 space-y-4 overflow-y-auto py-3',
          collapsed ? 'px-2' : 'px-2.5',
        )}
        aria-label="Main navigation"
      >
        {NAV_STRUCTURE.map((group) => {
          const isOpen = group.collapsible ? openGroups[group.id] !== false : true;
          return (
            <div key={group.id}>
              {!collapsed ? (
                group.collapsible ? (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{group.label}</span>
                    <ChevronDown
                      className={cn(
                        'h-3.5 w-3.5 transition-transform duration-150',
                        !isOpen && '-rotate-90',
                      )}
                    />
                  </button>
                ) : (
                  <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </p>
                )
              ) : (
                <div className="mx-2 my-1.5 h-px bg-border" aria-hidden="true" />
              )}

              {isOpen && (
                <ul className="mt-1 space-y-0.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = item.matchSections
                      ? item.matchSections.includes(activeSection)
                      : activeSection === item.id;
                    const count = item.badgeKey ? counts[item.badgeKey] : null;

                    const buttonEl = (
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        aria-label={item.label}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'group relative flex w-full items-center rounded-lg text-13 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          collapsed
                            ? 'min-h-[34px] justify-center px-2 py-1.5'
                            : 'min-h-[34px] justify-between px-2.5 py-1.5',
                          isActive
                            ? 'bg-brand-soft font-semibold text-foreground'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                        )}
                      >
                        {isActive && (
                          <span
                            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-brand"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={cn(
                            'flex items-center gap-2.5 whitespace-nowrap',
                            collapsed && 'justify-center',
                          )}
                        >
                          <Icon
                            className={cn(
                              'h-4 w-4 shrink-0 transition-colors',
                              isActive
                                ? 'text-brand'
                                : 'text-muted-foreground group-hover:text-foreground',
                            )}
                          />
                          {!collapsed && <span>{item.label}</span>}
                        </span>
                        {!collapsed && count !== null && (
                          <span
                            className={cn(
                              'ml-2 shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] font-medium tabular-nums',
                              isActive
                                ? 'border-brand-border bg-surface text-foreground'
                                : 'border-border bg-muted text-muted-foreground',
                            )}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );

                    return (
                      <li key={item.id}>
                        {collapsed ? (
                          <Tooltip
                            content={count !== null ? `${item.label} (${count})` : item.label}
                            side="right"
                          >
                            {buttonEl}
                          </Tooltip>
                        ) : (
                          buttonEl
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom footer */}
      <div className="border-t border-border p-2.5">
        {collapsed && (
          <Tooltip content="Expand sidebar" side="right">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              className="mb-1.5 flex w-full items-center justify-center rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </Tooltip>
        )}
        <button
          type="button"
          onClick={() => onOpenAbout?.()}
          title="Powered by KaniBiz"
          className="flex w-full items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img src={kanibizLogo} alt="KaniBiz" className="h-4 w-4 shrink-0 rounded object-cover" />
          <span className={collapsed ? 'sr-only' : undefined}>Powered by KaniBiz</span>
        </button>
      </div>
    </aside>
  );
}
