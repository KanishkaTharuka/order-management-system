import { RotateCcw, Search } from 'lucide-react';
import {
  LocationEntry,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  OrderFilterState,
  OrderSortOption,
  OrderStatus,
  RETURN_CONDITIONS,
  RETURN_CONDITION_LABELS,
  ReturnCondition,
} from '@toms/shared';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/FormControls';

interface OrderFilterToolbarProps {
  filters: OrderFilterState;
  onChange: (next: OrderFilterState) => void;
  onReset: () => void;
  locations: LocationEntry[];
  products: string[];
  hideStatusFilter?: boolean;
}

const SORT_LABELS: Partial<Record<OrderSortOption, string>> = {
  NEWEST: 'Newest Imported',
  OLDEST: 'Oldest Imported',
  RECENTLY_UPDATED: 'Recently Updated',
};

export function OrderFilterToolbar({
  filters,
  onChange,
  onReset,
  locations,
  products,
  hideStatusFilter = false,
}: OrderFilterToolbarProps) {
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

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <Input
            aria-label="Search orders"
            placeholder="Search customer name, phone, or Order ID..."
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            className="pl-9"
          />
        </div>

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
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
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
          aria-label="Filter by product"
          value={filters.product}
          onChange={(e) => onChange({ ...filters, product: e.target.value })}
        >
          <option value="">All Products</option>
          {products.map((prod) => (
            <option key={prod} value={prod}>
              {prod}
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

        <Button variant="outline" onClick={onReset} className="w-full">
          <RotateCcw className="h-3.5 w-3.5" />
          Reset Filters
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span>Imported Date Range:</span>
        <Input
          type="date"
          aria-label="Imported date from"
          value={filters.dateFrom}
          onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
          className="h-8 w-40 text-xs"
        />
        <span>to</span>
        <Input
          type="date"
          aria-label="Imported date to"
          value={filters.dateTo}
          onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
          className="h-8 w-40 text-xs"
        />
      </div>
    </div>
  );
}
