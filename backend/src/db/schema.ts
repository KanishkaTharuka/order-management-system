import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const nowIso = () => new Date().toISOString();

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    costPriceCents: integer('cost_price_cents').notNull().default(0),
    sellingPriceCents: integer('selling_price_cents').notNull().default(0),
    stockQuantity: integer('stock_quantity').notNull().default(0),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('products_name_nocase_idx').on(sql`"name" COLLATE NOCASE`),
  ],
);

export const suppliers = sqliteTable(
  'suppliers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    notes: text('notes').notNull().default(''),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('suppliers_name_nocase_idx').on(sql`"name" COLLATE NOCASE`),
    index('suppliers_active_name_idx').on(table.isActive, table.name),
  ],
);

export const stockPurchases = sqliteTable(
  'stock_purchases',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productName: text('product_name').notNull(),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    supplierName: text('supplier_name').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    transportCostCents: integer('transport_cost_cents').notNull().default(0),
    totalCostCents: integer('total_cost_cents').notNull(),
    purchaseDate: text('purchase_date').notNull(),
    paymentStatus: text('payment_status').notNull().default('PAID'),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('stock_purchases_date_created_idx').on(table.purchaseDate, table.createdAt),
    index('stock_purchases_product_date_idx').on(table.productId, table.purchaseDate),
    index('stock_purchases_supplier_date_idx').on(table.supplierId, table.purchaseDate),
  ],
);

export const importBatches = sqliteTable(
  'import_batches',
  {
    id: text('id').primaryKey(),
    importedAt: text('imported_at').notNull().$defaultFn(nowIso),
    sourceFilename: text('source_filename').notNull(),
    sheetName: text('sheet_name').notNull(),
    columnMappingUsed: text('column_mapping_used').notNull().default('{}'),
    totalRows: integer('total_rows').notNull(),
    importedCount: integer('imported_count').notNull(),
    failedCount: integer('failed_count').notNull(),
    duplicateCount: integer('duplicate_count').notNull(),
    skippedCount: integer('skipped_count').notNull().default(0),
    status: text('status').notNull(),
    errorSamples: text('error_samples').notNull().default('[]'),
  },
  (table) => [
    index('import_batches_imported_at_idx').on(table.importedAt),
  ],
);

export const exportBatches = sqliteTable(
  'export_batches',
  {
    id: text('id').primaryKey(),
    exportedAt: text('exported_at').notNull().$defaultFn(nowIso),
    fileName: text('file_name').notNull(),
    orderCount: integer('order_count').notNull(),
    processingStatus: text('processing_status').notNull().default('GENERATED'),
    confirmedAt: text('confirmed_at'),
  },
  (table) => [
    index('export_batches_exported_at_idx').on(table.exportedAt),
  ],
);

export const orders = sqliteTable(
  'orders',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id').notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    customerName: text('customer_name').notNull(),
    phoneNumber: text('phone_number').notNull(),
    secondaryPhoneNumber: text('secondary_phone_number').notNull().default(''),
    address: text('address').notNull(),
    province: text('province').notNull(),
    district: text('district').notNull(),
    city: text('city').notNull(),
    product: text('product').notNull(),
    quantity: integer('quantity').notNull(),
    orderAmountCents: integer('order_amount_cents').notNull().default(0),
    status: text('status').notNull().default('PENDING'),
    priority: text('priority').notNull().default('MEDIUM'),
    callOutcome: text('call_outcome').notNull().default('NONE'),
    notes: text('notes').notNull().default(''),
    cancellationReason: text('cancellation_reason'),
    cancelledAt: text('cancelled_at'),
    importBatchId: text('import_batch_id').references(() => importBatches.id, {
      onDelete: 'set null',
    }),
    importedDate: text('imported_date').notNull().$defaultFn(nowIso),
    lastExportBatchId: text('last_export_batch_id').references(() => exportBatches.id, {
      onDelete: 'set null',
    }),
    exportedAt: text('exported_at'),
    financeRecorded: integer('finance_recorded', { mode: 'boolean' })
      .notNull()
      .default(false),
    dispatchedAt: text('dispatched_at'),
    returnedAt: text('returned_at'),
    returnCondition: text('return_condition'),
    returnCourierFeeCents: integer('return_courier_fee_cents'),
    returnNote: text('return_note').notNull().default(''),
    version: integer('version').notNull().default(1),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedDate: text('updated_date').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('orders_filter_idx').on(
      table.status,
      table.priority,
      table.district,
      table.city,
      table.importedDate,
    ),
    index('orders_updated_date_idx').on(table.updatedDate),
    index('orders_phone_number_idx').on(table.phoneNumber),
    index('orders_order_id_idx').on(table.orderId),
    index('orders_dedupe_key_idx').on(table.dedupeKey),
    index('orders_dispatched_at_idx').on(table.dispatchedAt),
    index('orders_returned_at_idx').on(table.returnedAt),
  ],
);

export const exportBatchOrders = sqliteTable(
  'export_batch_orders',
  {
    batchId: text('batch_id')
      .notNull()
      .references(() => exportBatches.id, { onDelete: 'cascade' }),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.batchId, table.orderId] }),
  ],
);

export const financeCategories = sqliteTable(
  'finance_categories',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    name: text('name').notNull(),
    isSystem: integer('is_system', { mode: 'boolean' }).notNull().default(false),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('finance_categories_type_name_nocase_idx').on(
      table.type,
      sql`"name" COLLATE NOCASE`,
    ),
  ],
);

export const financeSettings = sqliteTable(
  'finance_settings',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    packagingCostCents: integer('packaging_cost_cents').notNull().default(0),
    shippingFeeCents: integer('shipping_fee_cents').notNull().default(0),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('finance_settings_key_idx').on(table.key),
  ],
);

export const adSpendRules = sqliteTable(
  'ad_spend_rules',
  {
    id: text('id').primaryKey(),
    key: text('key').notNull(),
    dailyAmountCents: integer('daily_amount_cents').notNull().default(0),
    startDate: text('start_date').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
    lastGeneratedDate: text('last_generated_date'),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('ad_spend_rules_key_idx').on(table.key),
  ],
);

export const adCampaignBudgets = sqliteTable(
  'ad_campaign_budgets',
  {
    id: text('id').primaryKey(),
    campaignName: text('campaign_name').notNull(),
    totalBudgetCents: integer('total_budget_cents').notNull(),
    days: integer('days').notNull(),
    startDate: text('start_date').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    lastGeneratedDate: text('last_generated_date'),
    note: text('note').notNull().default(''),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('ad_campaign_budgets_created_at_idx').on(table.createdAt),
  ],
);

export const financeEntries = sqliteTable(
  'finance_entries',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(),
    date: text('date').notNull(),
    amountCents: integer('amount_cents').notNull(),
    category: text('category').notNull(),
    note: text('note').notNull().default(''),
    source: text('source').notNull().default('MANUAL'),
    orderId: text('order_id').references(() => orders.id, { onDelete: 'restrict' }),
    campaignId: text('campaign_id').references(() => adCampaignBudgets.id, {
      onDelete: 'restrict',
    }),
    campaignName: text('campaign_name').notNull().default(''),
    isReversal: integer('is_reversal', { mode: 'boolean' }).notNull().default(false),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    index('finance_entries_type_date_created_idx').on(
      table.type,
      table.date,
      table.createdAt,
    ),
    index('finance_entries_type_category_date_idx').on(
      table.type,
      table.category,
      table.date,
    ),
    uniqueIndex('finance_entries_ad_auto_daily_idx')
      .on(table.date)
      .where(sql`source = 'AD_AUTO' AND campaign_id IS NULL`),
    uniqueIndex('finance_entries_ad_auto_campaign_idx')
      .on(table.date, table.campaignId)
      .where(sql`source = 'AD_AUTO' AND campaign_id IS NOT NULL`),
    uniqueIndex('finance_entries_order_dispatch_idx')
      .on(table.orderId, table.category)
      .where(sql`source = 'ORDER_DISPATCH'`),
    uniqueIndex('finance_entries_order_return_idx')
      .on(table.orderId, table.category, table.isReversal)
      .where(sql`source = 'ORDER_RETURN'`),
  ],
);

export const locations = sqliteTable(
  'locations',
  {
    id: text('id').primaryKey(),
    province: text('province').notNull(),
    district: text('district').notNull(),
    city: text('city').notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('locations_district_city_nocase_idx').on(
      sql`"district" COLLATE NOCASE`,
      sql`"city" COLLATE NOCASE`,
    ),
  ],
);

export const mappingPresets = sqliteTable(
  'mapping_presets',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    sheetName: text('sheet_name'),
    mapping: text('mapping').notNull(),
    createdAt: text('created_at').notNull().$defaultFn(nowIso),
    updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
  },
  (table) => [
    uniqueIndex('mapping_presets_name_idx').on(table.name),
  ],
);

export const appProfile = sqliteTable('app_profile', {
  id: text('id').primaryKey(),
  companyName: text('company_name').notNull().default(''),
  logoFilename: text('logo_filename'),
  wizardCompleted: integer('wizard_completed', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull().$defaultFn(nowIso),
  updatedAt: text('updated_at').notNull().$defaultFn(nowIso),
});
