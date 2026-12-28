import {
  AdCampaignBudgetRecord,
  AdSpendRuleRecord,
  AppProfileRecord,
  BackupInspectResponse,
  BackupRestoreResponse,
  DashboardOverviewResponse,
  DashboardStats,
  DEFAULT_BACKEND_HOST,
  DEFAULT_BACKEND_PORT,
  DesktopRuntimeConfig,
  ExportBatchRecord,
  ExportGenerateRequest,
  ExportGenerateResponse,
  FinanceCategoryRecord,
  FinanceEntryListResponse,
  FinanceEntryRecord,
  FinanceEntrySource,
  FinanceEntryType,
  FinanceReportSummary,
  FinanceSettingsRecord,
  HealthResponse,
  ImportBatchRecord,
  ImportColumnMapping,
  ImportCommitResponse,
  ImportInspectResponse,
  ImportPreviewResponse,
  LocationEntry,
  MappingPresetDTO,
  OrderFilterState,
  OrderListResponse,
  OrderPriority,
  OrderRecord,
  ProductRecord,
  PurchasePaymentStatus,
  ReportGroupBy,
  StockPurchaseListResponse,
  StockPurchaseRecord,
  SupplierRecord,
  UnmatchedOrderProduct,
  UpdateProfileRequest,
} from '@privateprofit/shared';

const FALLBACK_DEV_TOKEN =
  import.meta.env.VITE_DEV_API_TOKEN ?? 'dev-local-session-token-change-in-env';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getRuntimeConfig(): Promise<DesktopRuntimeConfig> {
  if (window.privateProfitAPI) {
    return window.privateProfitAPI.getRuntimeConfig();
  }

  return {
    backendUrl: `http://${DEFAULT_BACKEND_HOST}:${DEFAULT_BACKEND_PORT}`,
    apiToken: FALLBACK_DEV_TOKEN,
    platform: 'browser-preview',
    appVersion: '0.1.0',
    isPackaged: false,
  };
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<Response> {
  if (init.signal) {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(
        'Request timed out. Check that the local PrivateProfit API is running.',
        408,
        'REQUEST_TIMEOUT',
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function apiRequest<T>(
  cfg: DesktopRuntimeConfig,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetchWithTimeout(`${cfg.backendUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiToken}`,
      ...(init.headers ?? {}),
    },
  });

  if (!response.ok) {
    let code = 'API_ERROR';
    let message = `Request failed with status ${response.status}`;
    try {
      const errBody = (await response.json()) as { error?: string; message?: string };
      if (errBody.error) code = errBody.error;
      if (errBody.message) message = errBody.message;
    } catch {
      // Ignore JSON parse failure
    }
    throw new ApiError(message, response.status, code);
  }

  return response.json() as Promise<T>;
}

export async function fetchHealth(backendUrl: string): Promise<HealthResponse> {
  const response = await fetchWithTimeout(`${backendUrl}/api/health`, {}, 8_000);
  if (!response.ok) {
    throw new Error(`Health check failed with status ${response.status}`);
  }
  return response.json() as Promise<HealthResponse>;
}

export function fetchDashboardStats(cfg: DesktopRuntimeConfig): Promise<DashboardStats> {
  return apiRequest<DashboardStats>(cfg, '/api/v1/dashboard/stats');
}

export function fetchDashboardOverviewApi(
  cfg: DesktopRuntimeConfig,
  query: { from: string; to: string },
): Promise<DashboardOverviewResponse> {
  const params = new URLSearchParams({
    from: query.from,
    to: query.to,
  });
  return apiRequest<DashboardOverviewResponse>(
    cfg,
    `/api/v1/dashboard/overview?${params.toString()}`,
  );
}

export function fetchOrders(
  cfg: DesktopRuntimeConfig,
  filters: OrderFilterState,
  page: number,
  limit: number,
): Promise<OrderListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    sortBy: filters.sortBy,
  });
  if (filters.search) params.set('search', filters.search);
  if (filters.status !== 'ALL') params.set('status', filters.status);
  if (filters.returnCondition && filters.returnCondition !== 'ALL') {
    params.set('returnCondition', filters.returnCondition);
  }
  if (filters.priority !== 'ALL') params.set('priority', filters.priority);
  if (filters.province) params.set('province', filters.province);
  if (filters.district) params.set('district', filters.district);
  if (filters.city) params.set('city', filters.city);
  if (filters.product) params.set('product', filters.product);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);

  return apiRequest<OrderListResponse>(cfg, `/api/v1/orders?${params.toString()}`);
}

export interface CreateOrderPayload {
  orderId: string;
  customerName: string;
  phoneNumber: string;
  address: string;
  province: string;
  district: string;
  city: string;
  product: string;
  quantity: number;
  orderAmount: number;
  priority: OrderPriority;
  notes?: string;
}

export function createOrderApi(
  cfg: DesktopRuntimeConfig,
  payload: CreateOrderPayload,
): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(cfg, '/api/v1/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateOrderApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  payload: Record<string, unknown>,
): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(cfg, `/api/v1/orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export interface ReturnOrderPayload {
  condition: 'RESELLABLE' | 'DAMAGED';
  returnCourierFeeCents: number;
  note?: string;
  expectedVersion?: number;
}

export function returnOrderApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  payload: ReturnOrderPayload,
): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(cfg, `/api/v1/orders/${id}/return`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchLocations(cfg: DesktopRuntimeConfig): Promise<LocationEntry[]> {
  return apiRequest<LocationEntry[]>(cfg, '/api/v1/locations');
}

export function createLocationApi(
  cfg: DesktopRuntimeConfig,
  payload: { province: string; district: string; city: string },
): Promise<LocationEntry> {
  return apiRequest<LocationEntry>(cfg, '/api/v1/locations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateLocationActiveApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  isActive: boolean,
): Promise<LocationEntry> {
  return apiRequest<LocationEntry>(cfg, `/api/v1/locations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
}

export function exportBackupApi(cfg: DesktopRuntimeConfig): Promise<unknown> {
  return apiRequest<unknown>(cfg, '/api/v1/backup/export');
}

export function backupSqliteApi(
  cfg: DesktopRuntimeConfig,
  destinationPath: string,
): Promise<{ ok: boolean; filePath: string }> {
  return apiRequest<{ ok: boolean; filePath: string }>(cfg, '/api/v1/backup/sqlite', {
    method: 'POST',
    body: JSON.stringify({ destinationPath }),
  });
}

export function inspectRestoreBackupApi(
  cfg: DesktopRuntimeConfig,
  filePath: string,
): Promise<BackupInspectResponse> {
  return apiRequest<BackupInspectResponse>(cfg, '/api/v1/backup/restore/inspect', {
    method: 'POST',
    body: JSON.stringify({ filePath }),
  });
}

export function restoreBackupApi(
  cfg: DesktopRuntimeConfig,
  filePath: string,
): Promise<BackupRestoreResponse> {
  return apiRequest<BackupRestoreResponse>(cfg, '/api/v1/backup/restore', {
    method: 'POST',
    body: JSON.stringify({ filePath }),
  });
}

const PROFILE_CACHE_KEY = 'privateprofit_company_profile';

export function loadCachedProfile(): Pick<AppProfileRecord, 'companyName' | 'logoDataUrl'> {
  try {
    const raw = window.localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return { companyName: '', logoDataUrl: null };
    const parsed = JSON.parse(raw) as Partial<AppProfileRecord>;
    return {
      companyName: typeof parsed.companyName === 'string' ? parsed.companyName : '',
      logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : null,
    };
  } catch {
    return { companyName: '', logoDataUrl: null };
  }
}

export function saveCachedProfile(profile: Pick<AppProfileRecord, 'companyName' | 'logoDataUrl'>): void {
  try {
    window.localStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify({
        companyName: profile.companyName,
        logoDataUrl: profile.logoDataUrl,
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function fetchProfileApi(cfg: DesktopRuntimeConfig): Promise<AppProfileRecord> {
  return apiRequest<AppProfileRecord>(cfg, '/api/v1/profile');
}

export function updateProfileApi(
  cfg: DesktopRuntimeConfig,
  payload: UpdateProfileRequest,
): Promise<AppProfileRecord> {
  return apiRequest<AppProfileRecord>(cfg, '/api/v1/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function uploadProfileLogoApi(
  cfg: DesktopRuntimeConfig,
  dataUrl: string,
): Promise<AppProfileRecord> {
  return apiRequest<AppProfileRecord>(cfg, '/api/v1/profile/logo', {
    method: 'POST',
    body: JSON.stringify({ dataUrl }),
  });
}

export function deleteProfileLogoApi(cfg: DesktopRuntimeConfig): Promise<AppProfileRecord> {
  return apiRequest<AppProfileRecord>(cfg, '/api/v1/profile/logo', {
    method: 'DELETE',
  });
}

export function stageImportFileApi(
  cfg: DesktopRuntimeConfig,
  fileName: string,
  contentBase64: string,
): Promise<{ filePath: string }> {
  return apiRequest<{ filePath: string }>(cfg, '/api/v1/imports/stage', {
    method: 'POST',
    body: JSON.stringify({ fileName, contentBase64 }),
  });
}

export function inspectImportFileApi(
  cfg: DesktopRuntimeConfig,
  filePath: string,
  sheetName?: string,
): Promise<ImportInspectResponse> {
  return apiRequest<ImportInspectResponse>(cfg, '/api/v1/imports/inspect', {
    method: 'POST',
    body: JSON.stringify({ filePath, sheetName }),
  });
}

export interface ImportRequestPayload {
  filePath: string;
  sheetName?: string;
  mapping: ImportColumnMapping;
  defaultProduct?: string;
  defaultPriority?: OrderPriority;
}

export function previewImportApi(
  cfg: DesktopRuntimeConfig,
  payload: ImportRequestPayload,
): Promise<ImportPreviewResponse> {
  return apiRequest<ImportPreviewResponse>(cfg, '/api/v1/imports/preview', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function commitImportApi(
  cfg: DesktopRuntimeConfig,
  payload: ImportRequestPayload,
): Promise<ImportCommitResponse> {
  return apiRequest<ImportCommitResponse>(cfg, '/api/v1/imports/commit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchImportHistoryApi(
  cfg: DesktopRuntimeConfig,
): Promise<ImportBatchRecord[]> {
  return apiRequest<ImportBatchRecord[]>(cfg, '/api/v1/imports/history');
}

export function saveMappingPresetApi(
  cfg: DesktopRuntimeConfig,
  payload: { name: string; sheetName?: string; mapping: ImportColumnMapping },
): Promise<MappingPresetDTO> {
  return apiRequest<MappingPresetDTO>(cfg, '/api/v1/imports/presets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchEligibleExportsApi(
  cfg: DesktopRuntimeConfig,
  includePreviouslyExported: boolean,
): Promise<OrderRecord[]> {
  return apiRequest<OrderRecord[]>(
    cfg,
    `/api/v1/exports/eligible?includePreviouslyExported=${String(includePreviouslyExported)}`,
  );
}

export function fetchExportHistoryApi(
  cfg: DesktopRuntimeConfig,
): Promise<ExportBatchRecord[]> {
  return apiRequest<ExportBatchRecord[]>(cfg, '/api/v1/exports/history');
}

export function generateExportApi(
  cfg: DesktopRuntimeConfig,
  payload: ExportGenerateRequest,
): Promise<ExportGenerateResponse> {
  return apiRequest<ExportGenerateResponse>(cfg, '/api/v1/exports/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function confirmExportBatchApi(
  cfg: DesktopRuntimeConfig,
  batchId: string,
): Promise<ExportBatchRecord> {
  return apiRequest<ExportBatchRecord>(cfg, `/api/v1/exports/${batchId}/confirm`, {
    method: 'POST',
  });
}

export interface ProductPayload {
  name: string;
  costPriceCents?: number;
  sellingPriceCents?: number;
  stockQuantity?: number;
}

export function fetchProductsApi(cfg: DesktopRuntimeConfig): Promise<ProductRecord[]> {
  return apiRequest<ProductRecord[]>(cfg, '/api/v1/products');
}

export function fetchUnmatchedOrderProductsApi(
  cfg: DesktopRuntimeConfig,
): Promise<UnmatchedOrderProduct[]> {
  return apiRequest<UnmatchedOrderProduct[]>(cfg, '/api/v1/products/unmatched-order-names');
}

export function createProductApi(
  cfg: DesktopRuntimeConfig,
  payload: ProductPayload,
): Promise<ProductRecord> {
  return apiRequest<ProductRecord>(cfg, '/api/v1/products', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateProductApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  patch: Partial<ProductPayload>,
): Promise<ProductRecord> {
  return apiRequest<ProductRecord>(cfg, `/api/v1/products/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export interface SupplierPayload {
  name: string;
  phone?: string;
  notes?: string;
}

export function fetchSuppliersApi(cfg: DesktopRuntimeConfig): Promise<SupplierRecord[]> {
  return apiRequest<SupplierRecord[]>(cfg, '/api/v1/suppliers');
}

export function createSupplierApi(
  cfg: DesktopRuntimeConfig,
  payload: SupplierPayload,
): Promise<SupplierRecord> {
  return apiRequest<SupplierRecord>(cfg, '/api/v1/suppliers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateSupplierApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  patch: Partial<SupplierPayload> & { isActive?: boolean },
): Promise<SupplierRecord> {
  return apiRequest<SupplierRecord>(cfg, `/api/v1/suppliers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export interface StockPurchasePayload {
  productId: string;
  supplierId: string;
  quantity: number;
  unitPriceCents: number;
  transportCostCents: number;
  purchaseDate?: string;
  paymentStatus: PurchasePaymentStatus;
  notes?: string;
}

export interface StockPurchaseQuery {
  search?: string;
  supplierId?: string;
  productId?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'NEWEST' | 'OLDEST' | 'HIGHEST_TOTAL';
  page?: number;
  limit?: number;
}

export function fetchStockPurchasesApi(
  cfg: DesktopRuntimeConfig,
  query: StockPurchaseQuery = {},
): Promise<StockPurchaseListResponse> {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.supplierId) params.set('supplierId', query.supplierId);
  if (query.productId) params.set('productId', query.productId);
  if (query.dateFrom) params.set('dateFrom', query.dateFrom);
  if (query.dateTo) params.set('dateTo', query.dateTo);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const qs = params.toString();
  return apiRequest<StockPurchaseListResponse>(
    cfg,
    `/api/v1/purchases${qs ? `?${qs}` : ''}`,
  );
}

export function createStockPurchaseApi(
  cfg: DesktopRuntimeConfig,
  payload: StockPurchasePayload,
): Promise<StockPurchaseRecord> {
  return apiRequest<StockPurchaseRecord>(cfg, '/api/v1/purchases', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateStockPurchaseApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  patch: { paymentStatus?: PurchasePaymentStatus; notes?: string },
): Promise<StockPurchaseRecord> {
  return apiRequest<StockPurchaseRecord>(cfg, `/api/v1/purchases/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function fetchFinanceCategoriesApi(
  cfg: DesktopRuntimeConfig,
  type?: FinanceEntryType,
): Promise<FinanceCategoryRecord[]> {
  const qs = type ? `?type=${type}` : '';
  return apiRequest<FinanceCategoryRecord[]>(cfg, `/api/v1/finance/categories${qs}`);
}

export function createFinanceCategoryApi(
  cfg: DesktopRuntimeConfig,
  payload: { type: FinanceEntryType; name: string },
): Promise<FinanceCategoryRecord> {
  return apiRequest<FinanceCategoryRecord>(cfg, '/api/v1/finance/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateFinanceCategoryApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  patch: { name?: string; isActive?: boolean },
): Promise<FinanceCategoryRecord> {
  return apiRequest<FinanceCategoryRecord>(cfg, `/api/v1/finance/categories/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export interface FinanceEntryQuery {
  type: FinanceEntryType;
  search?: string;
  category?: string;
  source?: FinanceEntrySource;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'NEWEST' | 'OLDEST' | 'HIGHEST_AMOUNT';
  page?: number;
  limit?: number;
}

export function fetchFinanceEntriesApi(
  cfg: DesktopRuntimeConfig,
  query: FinanceEntryQuery,
): Promise<FinanceEntryListResponse> {
  const params = new URLSearchParams();
  params.set('type', query.type);
  if (query.search) params.set('search', query.search);
  if (query.category) params.set('category', query.category);
  if (query.source) params.set('source', query.source);
  if (query.dateFrom) params.set('dateFrom', query.dateFrom);
  if (query.dateTo) params.set('dateTo', query.dateTo);
  if (query.sortBy) params.set('sortBy', query.sortBy);
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  return apiRequest<FinanceEntryListResponse>(
    cfg,
    `/api/v1/finance/entries?${params.toString()}`,
  );
}

export function createFinanceEntryApi(
  cfg: DesktopRuntimeConfig,
  payload: { type: FinanceEntryType; date: string; amountCents: number; category: string; note?: string },
): Promise<FinanceEntryRecord> {
  return apiRequest<FinanceEntryRecord>(cfg, '/api/v1/finance/entries', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateFinanceEntryApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  patch: { date?: string; amountCents?: number; category?: string; note?: string },
): Promise<FinanceEntryRecord> {
  return apiRequest<FinanceEntryRecord>(cfg, `/api/v1/finance/entries/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteFinanceEntryApi(
  cfg: DesktopRuntimeConfig,
  id: string,
): Promise<{ deleted: boolean; id: string }> {
  return apiRequest<{ deleted: boolean; id: string }>(cfg, `/api/v1/finance/entries/${id}`, {
    method: 'DELETE',
  });
}

export function fetchAdSpendRuleApi(cfg: DesktopRuntimeConfig): Promise<AdSpendRuleRecord> {
  return apiRequest<AdSpendRuleRecord>(cfg, '/api/v1/finance/ads/rule');
}

export function saveAdSpendRuleApi(
  cfg: DesktopRuntimeConfig,
  payload: { dailyAmountCents: number; startDate: string; isActive: boolean; note?: string },
): Promise<AdSpendRuleRecord & { createdCount?: number }> {
  return apiRequest<AdSpendRuleRecord & { createdCount?: number }>(
    cfg,
    '/api/v1/finance/ads/rule',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );
}

export interface AdCampaignBudgetPayload {
  campaignName: string;
  totalBudgetCents: number;
  days: number;
  startDate: string;
  isActive: boolean;
  note?: string;
}

export function fetchAdCampaignsApi(
  cfg: DesktopRuntimeConfig,
): Promise<AdCampaignBudgetRecord[]> {
  return apiRequest<AdCampaignBudgetRecord[]>(cfg, '/api/v1/finance/ads/campaigns');
}

export function createAdCampaignApi(
  cfg: DesktopRuntimeConfig,
  payload: AdCampaignBudgetPayload,
): Promise<AdCampaignBudgetRecord & { createdCount?: number }> {
  return apiRequest<AdCampaignBudgetRecord & { createdCount?: number }>(
    cfg,
    '/api/v1/finance/ads/campaigns',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function updateAdCampaignApi(
  cfg: DesktopRuntimeConfig,
  id: string,
  payload: AdCampaignBudgetPayload,
): Promise<AdCampaignBudgetRecord & { createdCount?: number }> {
  return apiRequest<AdCampaignBudgetRecord & { createdCount?: number }>(
    cfg,
    `/api/v1/finance/ads/campaigns/${id}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );
}

export function fetchFinanceSettingsApi(
  cfg: DesktopRuntimeConfig,
): Promise<FinanceSettingsRecord> {
  return apiRequest<FinanceSettingsRecord>(cfg, '/api/v1/finance/settings');
}

export function saveFinanceSettingsApi(
  cfg: DesktopRuntimeConfig,
  payload: {
    packagingCostCents: number;
    shippingFeeCents: number;
    lowStockThreshold?: number;
  },
): Promise<FinanceSettingsRecord> {
  return apiRequest<FinanceSettingsRecord>(cfg, '/api/v1/finance/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchFinanceReportSummaryApi(
  cfg: DesktopRuntimeConfig,
  query: { dateFrom: string; dateTo: string; groupBy?: ReportGroupBy },
): Promise<FinanceReportSummary> {
  const params = new URLSearchParams();
  params.set('dateFrom', query.dateFrom);
  params.set('dateTo', query.dateTo);
  if (query.groupBy) params.set('groupBy', query.groupBy);
  return apiRequest<FinanceReportSummary>(
    cfg,
    `/api/v1/finance/reports/summary?${params.toString()}`,
  );
}
