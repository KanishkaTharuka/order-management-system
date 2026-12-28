import {
  CallOutcome,
  OrderPriority,
  OrderSortOption,
  OrderStatus,
  ReturnCondition,
} from './constants';

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  environment: string;
  timestamp: string;
  database: {
    configured: boolean;
    connected: boolean;
    message: string;
  };
}

export interface DesktopRuntimeConfig {
  backendUrl: string;
  apiToken: string;
  platform: string;
  appVersion: string;
  isPackaged: boolean;
}

export interface OrderRecord {
  id: string;
  orderId: string;
  customerName: string;
  phoneNumber: string;
  secondaryPhoneNumber?: string;
  address: string;
  province: string;
  district: string;
  city: string;
  product: string;
  quantity: number;
  orderAmount: number;
  status: OrderStatus;
  priority: OrderPriority;
  callOutcome: CallOutcome;
  notes: string;
  cancellationReason?: string;
  cancelledAt?: string | null;
  importedDate: string;
  updatedDate: string;
  exportedAt: string | null;
  lastExportBatchId?: string | null;
  financeRecorded: boolean;
  dispatchedAt?: string | null;
  returnedAt?: string | null;
  returnCondition?: ReturnCondition | null;
  returnCourierFeeCents?: number | null;
  returnNote?: string;
  version: number;
}

export interface LocationEntry {
  id: string;
  province: string;
  district: string;
  city: string;
  isActive: boolean;
}

export interface ImportBatchRecord {
  id: string;
  importedAt: string;
  sourceFilename: string;
  sheetName: string;
  totalRows: number;
  importedCount: number;
  failedCount: number;
  duplicateCount: number;
  status: 'COMPLETED' | 'PARTIAL' | 'FAILED';
}

export interface ExportBatchRecord {
  id: string;
  exportedAt: string;
  fileName: string;
  orderCount: number;
  processingStatus: 'GENERATED' | 'CONFIRMED_PROCESSED';
  confirmedAt?: string | null;
}

export interface DashboardStats {
  totalOrders: number;
  pendingOrders: number;
  contactingOrders: number;
  confirmedOrders: number;
  dispatchedOrders: number;
  returnedOrders: number;
  cancelledOrders: number;
  highPriorityOrders: number;
  recentImportsCount: number;
  recentUpdatesCount: number;
}

export interface OrderFilterState {
  search: string;
  status: OrderStatus | 'ALL';
  returnCondition?: ReturnCondition | 'ALL';
  priority: OrderPriority | 'ALL';
  province: string;
  district: string;
  city: string;
  product: string;
  dateFrom: string;
  dateTo: string;
  sortBy: OrderSortOption;
}

export interface AppSettingsState {
  refreshIntervalMs: number;
  autoSyncEnabled: boolean;
  defaultPriority: OrderPriority;
  pinLockEnabled: boolean;
}

export interface OrderListCounts {
  all: number;
  pending: number;
  contacting: number;
  confirmed: number;
  dispatched: number;
  returned: number;
  cancelled: number;
}

export interface OrderListResponse {
  items: OrderRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: OrderListCounts;
  products: string[];
}

export interface PinStatusResponse {
  configured: boolean;
  locked: boolean;
  storageProtected: boolean;
}

export type ImportFieldKey =
  | 'orderId'
  | 'customerName'
  | 'phoneNumber'
  | 'secondaryPhoneNumber'
  | 'address'
  | 'province'
  | 'district'
  | 'city'
  | 'product'
  | 'quantity'
  | 'orderAmount'
  | 'notes';

export type ImportColumnMapping = Partial<Record<ImportFieldKey, string>>;

export interface ImportInspectResponse {
  filePath: string;
  fileName: string;
  sheets: string[];
  selectedSheet: string;
  headers: string[];
  totalRows: number;
  suggestedMapping: ImportColumnMapping;
  presets: MappingPresetDTO[];
}

export interface MappingPresetDTO {
  id: string;
  name: string;
  sheetName?: string;
  mapping: ImportColumnMapping;
}

export interface ImportPreviewRow {
  rowNumber: number;
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  errors: string[];
  duplicateReason?: string;
  orderId: string;
  customerName: string;
  phoneNumber: string;
  secondaryPhoneNumber?: string;
  address: string;
  province: string;
  district: string;
  city: string;
  product: string;
  quantity: number;
  orderAmount: number;
  notes: string;
  dedupeKey: string;
}

export interface ImportPreviewResponse {
  fileName: string;
  sheetName: string;
  totalRows: number;
  emptyRowsSkipped: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  rows: ImportPreviewRow[];
}

export interface ImportCommitResponse {
  batch: ImportBatchRecord;
  importedCount: number;
  skippedInvalidCount: number;
  skippedDuplicateCount: number;
}

export type ExportFormatType = 'STANDARD_PRIVATEPROFIT' | 'COURIER_UPLOAD';

export interface ExportGenerateRequest {
  orderIds?: string[];
  includePreviouslyExported?: boolean;
  format: ExportFormatType;
  targetPath?: string;
}

export interface ExportGenerateResponse {
  batch: ExportBatchRecord;
  fileName: string;
  savedPath?: string;
  fileBase64?: string;
  exportedOrderCount: number;
}

export interface ProductRecord {
  id: string;
  name: string;
  costPriceCents: number;
  sellingPriceCents: number;
  stockQuantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PurchasePaymentStatus = 'PAID' | 'UNPAID';

export interface StockPurchaseRecord {
  id: string;
  productId: string;
  productName: string;
  supplierId: string;
  supplierName: string;
  quantity: number;
  unitPriceCents: number;
  transportCostCents: number;
  totalCostCents: number;
  purchaseDate: string;
  paymentStatus: PurchasePaymentStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockPurchaseListResponse {
  items: StockPurchaseRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export type FinanceEntryType = 'INCOME' | 'EXPENSE';
export type FinanceEntrySource = 'MANUAL' | 'AD_AUTO' | 'ORDER_DISPATCH' | 'ORDER_RETURN';

export interface FinanceCategoryRecord {
  id: string;
  type: FinanceEntryType;
  name: string;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceEntryRecord {
  id: string;
  type: FinanceEntryType;
  date: string;
  amountCents: number;
  category: string;
  note?: string;
  source: FinanceEntrySource;
  orderId?: string;
  campaignId?: string;
  campaignName?: string;
  isReversal: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceEntryListResponse {
  items: FinanceEntryRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  filteredTotalCents: number;
}

export interface AdSpendRuleRecord {
  id: string;
  dailyAmountCents: number;
  startDate: string;
  isActive: boolean;
  lastGeneratedDate: string | null;
  note?: string;
  updatedAt: string;
}

export interface AdCampaignBudgetRecord {
  id: string;
  campaignName: string;
  totalBudgetCents: number;
  days: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  lastGeneratedDate: string | null;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSettingsRecord {
  id: string;
  packagingCostCents: number;
  shippingFeeCents: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface UnmatchedOrderProduct {
  name: string;
  orderCount: number;
}

export type ReportGroupBy = 'day' | 'week' | 'month';

export interface ReportCategoryTotal {
  category: string;
  amountCents: number;
}

export interface ReportTimeSeriesBucket {
  period: string;
  label: string;
  incomeCents: number;
  expensesCents: number;
  profitCents: number;
}

export interface FinanceReportSummary {
  dateFrom: string;
  dateTo: string;
  groupBy: ReportGroupBy;
  totals: {
    incomeCents: number;
    expensesCents: number;
    profitCents: number;
  };
  incomeByCategory: ReportCategoryTotal[];
  expensesByCategory: ReportCategoryTotal[];
  counts: {
    dispatchedOrders: number;
    returnedOrders: number;
    returnedResellableOrders: number;
    returnedDamagedOrders: number;
  };
  returnLoss: {
    damagedProductCostCents: number;
    returnCourierCents: number;
    totalCents: number;
  };
  highlights: {
    adsTotalCents: number;
    packagingTotalCents: number;
    productCostTotalCents: number;
  };
  stockPurchases: {
    totalCents: number;
    unpaidTotalCents: number;
  };
  currentStockValueCents: number;
  timeSeries: ReportTimeSeriesBucket[];
}

export interface AppProfileRecord {
  configured: boolean;
  companyName: string;
  logoDataUrl: string | null;
  wizardCompleted: boolean;
  updatedAt: string | null;
}

export interface UpdateProfileRequest {
  companyName: string;
  wizardCompleted?: boolean;
}

export interface UploadProfileLogoRequest {
  dataUrl: string;
}

export type DashboardDatePreset =
  | 'today'
  | 'last_7_days'
  | 'this_month'
  | 'last_month'
  | 'custom';

export interface DashboardKpiValue {
  value: number;
  previousValue: number;
  changePct: number | null;
}

export interface DashboardMarginKpiValue {
  value: number | null;
  previousValue: number | null;
  changePct: number | null;
}

export interface DashboardAttentionLowStockProduct {
  id: string;
  name: string;
  stockQuantity: number;
}

export interface DashboardAttentionItems {
  pendingConfirmationCount: number;
  awaitingDispatchCount: number;
  lowStockThreshold: number;
  lowStockCount: number;
  lowStockProducts: DashboardAttentionLowStockProduct[];
  expensesExceedIncome: boolean;
  returnRatePct: number;
  highReturnRate: boolean;
}

export interface DashboardFunnelCounts {
  total: number;
  confirmed: number;
  dispatched: number;
  returned: number;
  cancelled: number;
}

export interface DashboardTopProduct {
  productName: string;
  quantity: number;
  revenueCents: number;
  profitCents: number | null;
}

export interface DashboardOverviewResponse {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  groupBy: ReportGroupBy;
  kpis: {
    totalOrders: DashboardKpiValue;
    pendingOrders: DashboardKpiValue;
    dispatchedOrders: DashboardKpiValue;
    returnRatePct: DashboardKpiValue;
    incomeCents: DashboardKpiValue;
    expensesCents: DashboardKpiValue;
    netProfitCents: DashboardKpiValue;
    profitMarginPct: DashboardMarginKpiValue;
  };
  attention: DashboardAttentionItems;
  series: ReportTimeSeriesBucket[];
  funnel: DashboardFunnelCounts;
  topProducts: DashboardTopProduct[];
  expenseCategories: ReportCategoryTotal[];
}





export interface BackupInspectResponse {
  fileName: string;
  fileSizeBytes: number;
  modifiedAt: string;
  ordersCount: number;
  productsCount: number;
  latestOrderDate: string | null;
}

export interface BackupRestoreResponse {
  ok: boolean;
  safetyBackupPath: string;
  restoredFrom: string;
}
