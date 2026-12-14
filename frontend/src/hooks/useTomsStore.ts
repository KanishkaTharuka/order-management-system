import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppSettingsState,
  CallOutcome,
  DashboardStats,
  DEFAULT_REFRESH_INTERVAL_MS,
  DesktopRuntimeConfig,
  ExportBatchRecord,
  ImportBatchRecord,
  LocationEntry,
  OrderFilterState,
  OrderListCounts,
  OrderPriority,
  OrderRecord,
  OrderStatus,
  ProductRecord,
  SupplierRecord,
} from '@toms/shared';
import {
  connectDatabaseUriApi,
  createLocationApi,
  createOrderApi,
  CreateOrderPayload,
  createProductApi,
  createSupplierApi,
  exportBackupApi,
  fetchDashboardStats,
  fetchExportHistoryApi,
  fetchHealth,
  fetchImportHistoryApi,
  fetchLocations,
  fetchOrders,
  fetchProductsApi,
  fetchSuppliersApi,
  getRuntimeConfig,
  ProductPayload,
  SupplierPayload,
  ReturnOrderPayload,
  returnOrderApi,
  updateLocationActiveApi,
  updateOrderApi,
  updateProductApi,
  updateSupplierApi,
} from '@/services/apiClient';

export const DEFAULT_ORDER_FILTERS: OrderFilterState = {
  search: '',
  status: 'ALL',
  returnCondition: 'ALL',
  priority: 'ALL',
  province: '',
  district: '',
  city: '',
  product: '',
  dateFrom: '',
  dateTo: '',
  sortBy: 'NEWEST',
};

export interface OrderUpdatePatch {
  customerName?: string;
  phoneNumber?: string;
  secondaryPhoneNumber?: string;
  address?: string;
  province?: string;
  district?: string;
  city?: string;
  product?: string;
  quantity?: number;
  orderAmount?: number;
  status?: OrderStatus;
  priority?: OrderPriority;
  callOutcome?: CallOutcome;
  notes?: string;
  cancellationReason?: string;
}

const EMPTY_STATS: DashboardStats = {
  totalOrders: 0,
  pendingOrders: 0,
  contactingOrders: 0,
  confirmedOrders: 0,
  dispatchedOrders: 0,
  returnedOrders: 0,
  cancelledOrders: 0,
  highPriorityOrders: 0,
  recentImportsCount: 0,
  recentUpdatesCount: 0,
};

const EMPTY_COUNTS: OrderListCounts = {
  all: 0,
  pending: 0,
  contacting: 0,
  confirmed: 0,
  dispatched: 0,
  returned: 0,
  cancelled: 0,
};

const SETTINGS_STORAGE_KEY = 'toms.workspace.settings.v1';
const ALLOWED_REFRESH_INTERVALS = [5000, 8000, 10000];

const DEFAULT_SETTINGS: AppSettingsState = {
  refreshIntervalMs: DEFAULT_REFRESH_INTERVAL_MS,
  autoSyncEnabled: true,
  defaultPriority: 'MEDIUM',
  pinLockEnabled: true,
};

function loadPersistedSettings(): AppSettingsState {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettingsState>;
    return {
      refreshIntervalMs: ALLOWED_REFRESH_INTERVALS.includes(Number(parsed.refreshIntervalMs))
        ? Number(parsed.refreshIntervalMs)
        : DEFAULT_SETTINGS.refreshIntervalMs,
      autoSyncEnabled:
        typeof parsed.autoSyncEnabled === 'boolean'
          ? parsed.autoSyncEnabled
          : DEFAULT_SETTINGS.autoSyncEnabled,
      defaultPriority:
        parsed.defaultPriority === 'LOW' ||
        parsed.defaultPriority === 'MEDIUM' ||
        parsed.defaultPriority === 'HIGH'
          ? parsed.defaultPriority
          : DEFAULT_SETTINGS.defaultPriority,
      pinLockEnabled:
        typeof parsed.pinLockEnabled === 'boolean'
          ? parsed.pinLockEnabled
          : DEFAULT_SETTINGS.pinLockEnabled,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function useTomsStore(
  effectiveFilters: OrderFilterState,
  page: number,
  pageSize: number,
  isUnlocked: boolean,
  pausePolling = false,
) {
  const [runtimeConfig, setRuntimeConfig] = useState<DesktopRuntimeConfig | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [atlasConfigured, setAtlasConfigured] = useState(false);
  const [atlasConnected, setAtlasConnected] = useState(false);
  const [atlasMessage, setAtlasMessage] = useState('Checking database connection...');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [counts, setCounts] = useState<OrderListCounts>(EMPTY_COUNTS);
  const [products, setProducts] = useState<string[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [locations, setLocations] = useState<LocationEntry[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<ProductRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [importBatches, setImportBatches] = useState<ImportBatchRecord[]>([]);
  const [exportBatches, setExportBatches] = useState<ExportBatchRecord[]>([]);

  const [settings, setSettings] = useState<AppSettingsState>(loadPersistedSettings);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(new Date().toISOString());
  const refreshSeqRef = useRef(0);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  const enabled = isUnlocked || (!window.tomsAPI && !settings.pinLockEnabled);

  const refreshData = useCallback(
    async (silent = false) => {
      if (!enabled) return;
      const requestSeq = ++refreshSeqRef.current;
      if (!silent) setIsLoading(true);
      let healthSucceeded = false;

      try {
        const cfg = runtimeConfig ?? (await getRuntimeConfig());
        if (!runtimeConfig) setRuntimeConfig(cfg);

        const health = await fetchHealth(cfg.backendUrl);
        healthSucceeded = true;
        if (requestSeq !== refreshSeqRef.current) return;

        setBackendConnected(true);
        setAtlasConfigured(health.database.configured);
        setAtlasConnected(health.database.connected);
        setAtlasMessage(health.database.message);

        if (!health.database.connected) {
          setError(health.database.message);
          return;
        }

        const [
          ordersRes,
          statsRes,
          locationsRes,
          catalogProductsRes,
          suppliersRes,
          importHistoryRes,
          exportHistoryRes,
        ] = await Promise.all([
          fetchOrders(cfg, effectiveFilters, page, pageSize),
          fetchDashboardStats(cfg),
          fetchLocations(cfg),
          fetchProductsApi(cfg),
          fetchSuppliersApi(cfg),
          fetchImportHistoryApi(cfg),
          fetchExportHistoryApi(cfg),
        ]);

        if (requestSeq !== refreshSeqRef.current) return;

        setOrders(ordersRes.items);
        setTotal(ordersRes.total);
        setTotalPages(ordersRes.totalPages);
        setCounts(ordersRes.counts);
        setProducts(ordersRes.products);
        setStats(statsRes);
        setLocations(locationsRes);
        setCatalogProducts(catalogProductsRes);
        setSuppliers(suppliersRes);
        setImportBatches(importHistoryRes);
        setExportBatches(exportHistoryRes);
        setError(null);
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        if (requestSeq !== refreshSeqRef.current) return;
        if (!healthSucceeded) {
          setBackendConnected(false);
          setAtlasConnected(false);
        }
        const msg = err instanceof Error ? err.message : 'Failed to communicate with local API.';
        setError(msg);
      } finally {
        if (!silent && requestSeq === refreshSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [enabled, runtimeConfig, effectiveFilters, page, pageSize],
  );

  useEffect(() => {
    void refreshData(false);
  }, [refreshData]);

  // Background polling for cross-device sync (paused while editing modals are open)
  useEffect(() => {
    if (!enabled || !settings.autoSyncEnabled || pausePolling) return;
    const timer = setInterval(() => {
      void refreshData(true);
    }, settings.refreshIntervalMs);
    return () => clearInterval(timer);
  }, [enabled, settings.autoSyncEnabled, settings.refreshIntervalMs, pausePolling, refreshData]);

  const createOrder = useCallback(
    async (payload: CreateOrderPayload) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createOrderApi(cfg, payload);
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const updateOrder = useCallback(
    async (id: string, patch: OrderUpdatePatch, expectedVersion?: number) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      try {
        await updateOrderApi(cfg, id, {
          ...patch,
          ...(expectedVersion !== undefined ? { expectedVersion } : {}),
        });
        await refreshData(false);
      } catch (err) {
        await refreshData(true);
        throw err;
      }
    },
    [runtimeConfig, refreshData],
  );

  const returnOrder = useCallback(
    async (id: string, payload: ReturnOrderPayload) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      try {
        await returnOrderApi(cfg, id, payload);
        await refreshData(false);
      } catch (err) {
        await refreshData(true);
        throw err;
      }
    },
    [runtimeConfig, refreshData],
  );

  const addLocation = useCallback(
    async (province: string, district: string, city: string) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createLocationApi(cfg, { province, district, city });
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const toggleLocationActive = useCallback(
    async (id: string) => {
      const target = locations.find((l) => l.id === id);
      if (!target) return;
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateLocationActiveApi(cfg, id, !target.isActive);
      await refreshData(false);
    },
    [locations, runtimeConfig, refreshData],
  );

  const addCatalogProduct = useCallback(
    async (payload: ProductPayload) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createProductApi(cfg, payload);
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const updateCatalogProduct = useCallback(
    async (id: string, patch: Partial<ProductPayload>) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateProductApi(cfg, id, patch);
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const addSupplier = useCallback(
    async (payload: SupplierPayload) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createSupplierApi(cfg, payload);
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const updateSupplier = useCallback(
    async (id: string, patch: Partial<SupplierPayload> & { isActive?: boolean }) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateSupplierApi(cfg, id, patch);
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const connectAtlasUri = useCallback(
    async (uri: string) => {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      if (window.tomsAPI) {
        const stored = await window.tomsAPI.saveAtlasUri(uri);
        if (!stored.ok) {
          throw new Error(stored.error ?? 'Failed to encrypt URI in OS keychain.');
        }
      }
      await connectDatabaseUriApi(cfg, uri);
      await refreshData(false);
    },
    [runtimeConfig, refreshData],
  );

  const downloadBackup = useCallback(async () => {
    const cfg = runtimeConfig ?? (await getRuntimeConfig());
    const data = await exportBackupApi(cfg);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `TOMS_Atlas_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }, [runtimeConfig]);

  return {
    runtimeConfig,
    backendConnected,
    atlasConfigured,
    atlasConnected,
    atlasMessage,
    orders,
    total,
    totalPages,
    counts,
    products,
    stats,
    locations,
    catalogProducts,
    suppliers,
    importBatches,
    exportBatches,
    settings,
    setSettings,
    isLoading,
    error,
    lastSyncedAt,
    refreshData,
    createOrder,
    updateOrder,
    returnOrder,
    addLocation,
    toggleLocationActive,
    addCatalogProduct,
    updateCatalogProduct,
    addSupplier,
    updateSupplier,
    connectAtlasUri,
    downloadBackup,
  };
}
