import { useState } from 'react';
import { ChevronDown, Columns3, Plus, RotateCcw, Rows3, Search } from 'lucide-react';
import {
  LocationEntry,
  ORDER_PRIORITIES,
  ORDER_PRIORITY_LABELS,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  OrderFilterState,
  OrderPriority,
  OrderSortOption,
  OrderStatus,
  ProductRecord,
  RETURN_CONDITIONS,
  RETURN_CONDITION_LABELS,
  ReturnCondition,
} from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Dropdown, DropdownSeparator } from '@/components/ui/Dropdown';
import { Input, Select } from '@/components/ui/FormControls';
import { cn } from '@/utils/formatters';
import {
  ORDER_COLUMNS,
  OrderColumnId,
  OrderColumnVisibility,
  TableDensity,
} from './orderColumns';

export const FILTERS_OPEN_STORAGE_KEY = 'privateprofit_orders_filters_open_v1';

function readStoredFiltersOpen(): boolean {
  try {
    return window.localStorage.getItem(FILTERS_OPEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface OrderFilterToolbarProps {
  title?: string;
  filters: OrderFilterState;
  onChange: (next: OrderFilterState) => void;
  onReset: () => void;
  locations: LocationEntry[];
  products: string[];
  productStockByName?: Map<string, ProductRecord>;
  hideStatusFilter?: boolean;
  columnVisibility?: OrderColumnVisibility;
  onToggleColumn?: (id: OrderColumnId) => void;
  onResetColumns?: () => void;
  onShowAllColumns?: () => void;
  density?: TableDensity;
  onChangeDensity?: (density: TableDensity) => void;
  onAddOrder?: () => void;
  addOrderDisabled?: boolean;
}

const SORT_LABELS: Partial<Record<OrderSortOption, string>> = {
  NEWEST: 'Newest Imported',
  OLDEST: 'Oldest Imported',
  RECENTLY_UPDATED: 'Recently Updated',
};

export function OrderFilterToolbar({
  title,
  filters,
  onChange,
  onReset,
  locations,
  products,
  productStockByName,
  hideStatusFilter = false,
  columnVisibility,
  onToggleColumn,
  onResetColumns,
  onShowAllColumns,
  density = 'comfortable',
  onChangeDensity,
  onAddOrder,
  addOrderDisabled = false,
}: OrderFilterToolbarProps) {
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() => readStoredFiltersOpen());

  const toggleFiltersOpen = () => {
    setFiltersOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(FILTERS_OPEN_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const activeLocations = locations.filter((l) => l.isActive);

  const provinces = Array.from(new Set(activeLocations.map((l) => l.province))).sort();
  const districts = Array.from(
    new Set(
      activeLocations
        .filter((l) => !filters.province || l.province === filters.province)
        .map((l) => l.district),
    ),
  ).sort();
  const cities = Array.from(
    new Set(
      activeLocations
        .filter(
          (l) =>
            (!filters.province || l.province === filters.province) &&
            (!filters.district || l.district === filters.district),
        )
        .map((l) => l.city),
    ),
  ).sort();

  const visibleCount = columnVisibility
    ? ORDER_COLUMNS.filter((c) => columnVisibility[c.id]).length
    : ORDER_COLUMNS.length;

  const hiddenFilterCount =
    (!hideStatusFilter && filters.status !== 'ALL' ? 1 : 0) +
    (filters.priority !== 'ALL' ? 1 : 0) +
    (filters.status === 'RETURNED' && filters.returnCondition && filters.returnCondition !== 'ALL'
      ? 1
      : 0) +
    (filters.province ? 1 : 0) +
    (filters.district ? 1 : 0) +
    (filters.city ? 1 : 0) +
    (filters.dateFrom ? 1 : 0) +
    (filters.dateTo ? 1 : 0) +
    (filters.sortBy !== 'NEWEST' ? 1 : 0);

  return (
    <div className="space-y-3">
      {/* Main header + controls row */}
      <div className="flex flex-wrap items-center gap-2.5">
        {title && (
          <h2 className="mr-2 shrink-0 text-lg font-semibold tracking-tight text-foreground">
            {title}
          </h2>
        )}

        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Search orders"
            placeholder="Search customer, phone, or Order ID..."
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            className="pl-9"
          />
        </div>

        <Select
          aria-label="Filter by product"
          value={filters.product}
          onChange={(e) => onChange({ ...filters, product: e.target.value })}
          className="w-40 shrink-0"
        >
          <option value="">All Products</option>
          {products.map((prod) => {
            const matched = productStockByName?.get(prod.trim().toLowerCase());
            return (
              <option key={prod} value={prod}>
                {matched ? `${prod} (Stock: ${matched.stockQuantity})` : prod}
              </option>
            );
          })}
        </Select>

        {onChangeDensity && (
          <div
            role="group"
            aria-label="Table density"
            className="inline-flex shrink-0 items-center rounded-lg border border-border bg-muted p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeDensity('comfortable')}
              aria-pressed={density === 'comfortable'}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                density === 'comfortable'
                  ? 'bg-surface text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Rows3 className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Comfortable</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeDensity('compact')}
              aria-pressed={density === 'compact'}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                density === 'compact'
                  ? 'bg-surface text-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span className="hidden xl:inline">Compact</span>
              <span className="xl:hidden">Dense</span>
            </button>
          </div>
        )}

        {columnVisibility && onToggleColumn && (
          <Dropdown
            align="right"
            menuClassName="w-60 p-2"
            trigger={
              <Button variant="outline" size="sm" aria-label="Customize columns">
                <Columns3 className="h-3.5 w-3.5" />
                <span>Columns</span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                  {visibleCount}
                </span>
              </Button>
            }
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between px-1.5 py-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Visible Columns
                </span>
              </div>
              <div className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
                {ORDER_COLUMNS.map((col) => {
                  const checked = Boolean(columnVisibility[col.id]);
                  return (
                    <label
                      key={col.id}
                      className={cn(
                        'flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 text-xs transition-colors hover:bg-muted',
                        col.required && 'cursor-not-allowed opacity-70',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={col.required}
                          onChange={() => onToggleColumn(col.id)}
                          className="h-3.5 w-3.5 rounded border-input accent-brand"
                        />
                        <span className="font-medium text-foreground">{col.label}</span>
                      </span>
                      {col.required && (
                        <span className="text-[10px] text-muted-foreground">Required</span>
                      )}
                    </label>
                  );
                })}
              </div>
              <DropdownSeparator />
              <div className="flex items-center justify-between gap-2 px-1 pt-0.5">
                {onResetColumns && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 flex-1 text-xs"
                    onClick={onResetColumns}
                  >
                    Reset to default
                  </Button>
                )}
                {onShowAllColumns && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 flex-1 text-xs"
                    onClick={onShowAllColumns}
                  >
                    Show all
                  </Button>
                )}
              </div>
            </div>
          </Dropdown>
        )}

        <Button
          type="button"
          variant={filtersOpen || hiddenFilterCount > 0 ? 'secondary' : 'outline'}
          size="sm"
          onClick={toggleFiltersOpen}
          aria-expanded={filtersOpen}
          aria-controls="orders-advanced-filters"
          aria-label="Toggle filters"
          title="More filters"
          className="shrink-0 gap-1.5"
        >
          <ChevronDown
            className={cn(
              'h-4 w-4 transition-transform duration-150',
              filtersOpen && 'rotate-180',
            )}
          />
          {hiddenFilterCount > 0 && (
            <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold tabular-nums text-brand-foreground">
              {hiddenFilterCount}
            </span>
          )}
        </Button>

        {onAddOrder && (
          <Button
            size="sm"
            onClick={onAddOrder}
            disabled={addOrderDisabled}
            className="shrink-0"
          >
            <Plus className="h-4 w-4" />
            Add Manual Order
          </Button>
        )}
      </div>

      {/* Collapsible advanced filters panel */}
      <div
        id="orders-advanced-filters"
        aria-hidden={!filtersOpen}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-150 ease-out',
          filtersOpen ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="overflow-hidden">
          <div className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-soft">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
              {!hideStatusFilter && (
                <Select
                  aria-label="Filter by status"
                  value={filters.status}
                  onChange={(e) =>
                    onChange({
                      ...filters,
                      status: e.target.value as OrderStatus | 'ALL',
                      returnCondition:
                        e.target.value === 'RETURNED' ? (filters.returnCondition ?? 'ALL') : 'ALL',
                    })
                  }
                >
                  <option value="ALL">All Statuses</option>
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {ORDER_STATUS_LABELS[st]}
                    </option>
                  ))}
                </Select>
              )}

              <Select
                aria-label="Filter by priority"
                value={filters.priority}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    priority: e.target.value as OrderPriority | 'ALL',
                  })
                }
              >
                <option value="ALL">All Priorities</option>
                {ORDER_PRIORITIES.map((pr) => (
                  <option key={pr} value={pr}>
                    {ORDER_PRIORITY_LABELS[pr]}
                  </option>
                ))}
              </Select>

              {filters.status === 'RETURNED' && (
                <Select
                  aria-label="Filter by return condition"
                  value={filters.returnCondition ?? 'ALL'}
                  onChange={(e) =>
                    onChange({
                      ...filters,
                      returnCondition: e.target.value as ReturnCondition | 'ALL',
                    })
                  }
                >
                  <option value="ALL">All Return Conditions</option>
                  {RETURN_CONDITIONS.map((cond) => (
                    <option key={cond} value={cond}>
                      {cond === 'DAMAGED' ? 'Damaged (Return Loss)' : RETURN_CONDITION_LABELS[cond]}
                    </option>
                  ))}
                </Select>
              )}

              <Select
                aria-label="Filter by province"
                value={filters.province}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    province: e.target.value,
                    district: '',
                    city: '',
                  })
                }
              >
                <option value="">All Provinces</option>
                {provinces.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by district"
                value={filters.district}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    district: e.target.value,
                    city: '',
                  })
                }
              >
                <option value="">All Districts</option>
                {districts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Filter by city"
                value={filters.city}
                onChange={(e) => onChange({ ...filters, city: e.target.value })}
              >
                <option value="">All Cities / Towns</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>

              <Select
                aria-label="Sort orders"
                value={filters.sortBy}
                onChange={(e) =>
                  onChange({ ...filters, sortBy: e.target.value as OrderSortOption })
                }
              >
                {(Object.keys(SORT_LABELS) as OrderSortOption[]).map((key) => (
                  <option key={key} value={key}>
                    Sort: {SORT_LABELS[key]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-muted-foreground">Imported date:</span>
                <Input
                  type="date"
                  aria-label="Imported date from"
                  value={filters.dateFrom}
                  onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
                  className="h-8 w-36 text-xs tabular-nums"
                />
                <span>to</span>
                <Input
                  type="date"
                  aria-label="Imported date to"
                  value={filters.dateTo}
                  onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
                  className="h-8 w-36 text-xs tabular-nums"
                />
              </div>

              <Button variant="outline" size="sm" onClick={onReset}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Filters
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
