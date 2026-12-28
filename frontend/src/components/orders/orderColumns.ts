export type OrderColumnId =
  | 'orderId'
  | 'customerName'
  | 'phoneNumber'
  | 'address'
  | 'city'
  | 'district'
  | 'product'
  | 'quantity'
  | 'orderAmount'
  | 'status'
  | 'priority'
  | 'callOutcome'
  | 'notes'
  | 'importedDate'
  | 'updatedDate';

export interface OrderColumnMeta {
  id: OrderColumnId;
  label: string;
  required?: boolean;
  defaultVisible: boolean;
}

export const ORDER_COLUMNS: OrderColumnMeta[] = [
  { id: 'orderId', label: 'Order ID', defaultVisible: true },
  { id: 'customerName', label: 'Customer', required: true, defaultVisible: true },
  { id: 'phoneNumber', label: 'Phone', defaultVisible: true },
  { id: 'address', label: 'Address', defaultVisible: false },
  { id: 'city', label: 'City', defaultVisible: false },
  { id: 'district', label: 'District', defaultVisible: true },
  { id: 'product', label: 'Product', defaultVisible: true },
  { id: 'quantity', label: 'Qty', defaultVisible: true },
  { id: 'orderAmount', label: 'Amount', defaultVisible: true },
  { id: 'status', label: 'Status', required: true, defaultVisible: true },
  { id: 'priority', label: 'Priority', defaultVisible: true },
  { id: 'callOutcome', label: 'Call outcome', defaultVisible: true },
  { id: 'notes', label: 'Notes', defaultVisible: false },
  { id: 'importedDate', label: 'Imported date', defaultVisible: false },
  { id: 'updatedDate', label: 'Updated', defaultVisible: true },
];

export type OrderColumnVisibility = Record<OrderColumnId, boolean>;
export type TableDensity = 'comfortable' | 'compact';

export const DEFAULT_ORDER_COLUMN_VISIBILITY: OrderColumnVisibility = ORDER_COLUMNS.reduce(
  (acc, col) => {
    acc[col.id] = col.defaultVisible;
    return acc;
  },
  {} as OrderColumnVisibility,
);

export const ALL_ORDER_COLUMNS_VISIBLE: OrderColumnVisibility = ORDER_COLUMNS.reduce(
  (acc, col) => {
    acc[col.id] = true;
    return acc;
  },
  {} as OrderColumnVisibility,
);

const COLUMN_STORAGE_PREFIX = 'privateprofit_orders_columns_v1:';
const DENSITY_STORAGE_KEY = 'privateprofit_orders_density_v1';

export function getColumnStorageKey(userKey = 'default'): string {
  const normalized = userKey.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'default';
  return `${COLUMN_STORAGE_PREFIX}${normalized}`;
}

export function sanitizeColumnVisibility(
  raw: unknown,
): OrderColumnVisibility {
  const next: OrderColumnVisibility = { ...DEFAULT_ORDER_COLUMN_VISIBILITY };
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>;
    for (const col of ORDER_COLUMNS) {
      if (col.required) {
        next[col.id] = true;
      } else if (typeof record[col.id] === 'boolean') {
        next[col.id] = record[col.id] as boolean;
      }
    }
  }
  return next;
}

export function loadOrderColumnVisibility(userKey = 'default'): OrderColumnVisibility {
  try {
    const raw = window.localStorage.getItem(getColumnStorageKey(userKey));
    if (!raw) return { ...DEFAULT_ORDER_COLUMN_VISIBILITY };
    return sanitizeColumnVisibility(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ORDER_COLUMN_VISIBILITY };
  }
}

export function saveOrderColumnVisibility(
  visibility: OrderColumnVisibility,
  userKey = 'default',
): void {
  try {
    const sanitized = sanitizeColumnVisibility(visibility);
    window.localStorage.setItem(getColumnStorageKey(userKey), JSON.stringify(sanitized));
  } catch {
    // Ignore storage errors
  }
}

export function loadTableDensity(): TableDensity {
  try {
    const raw = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return raw === 'compact' ? 'compact' : 'comfortable';
  } catch {
    return 'comfortable';
  }
}

export function saveTableDensity(density: TableDensity): void {
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density);
  } catch {
    // Ignore storage errors
  }
}
