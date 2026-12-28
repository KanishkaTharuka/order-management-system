# TOMS Finance – Progress

## Project summary
- Existing app: order management only (statuses: pending, contacting customer, confirmed, canceled; DISPATCHED will be added in Step 4).
- Finance is being built SIMPLY, step by step. No ledger, no weighted average, no snapshot, no equity, no period lock, no settlement batches.
- Currency LKR. Timezone Asia/Colombo. Money stored as integer cents, never float.

## Fixed business rules
- Product cost price is set in one place on the product and updated to the latest purchase cost (`Math.round(unitPriceCents + transportCostCents / quantity)`) whenever a stock purchase is recorded.
- Packaging cost: one default value in Finance Settings, same for every order.
- Courier cost = customer shipping fee: one default value in Finance Settings, same for every order.
- When an order becomes DISPATCHED (once only): reduce stock, add income, and add expenses automatically using `Product Cost` (latest purchase cost x qty), `Packaging`, and `Courier`.
  - Income = `Order Sales` (item selling amounts) + `Courier` (shipping fee)
  - Expenses = `Product Cost` (product cost x qty) + `Packaging` + `Courier`
  - Profit = `Order Sales` - `Product Cost` - `Packaging` (courier in and out cancels out)
- When a DISPATCHED order is marked RETURNED (once only, see Step 5):
  - Reverses `Order Sales` and `Courier` income, reverses `Courier` expense, and records `Return Courier` expense (if > 0).
  - If `RESELLABLE`: restores product stock and reverses `Product Cost` expense.
  - If `DAMAGED`: keeps stock reduced and keeps `Product Cost` expense (counted as Return Loss).
- financeRecorded flag on the order prevents duplicate dispatch entries; RETURNED orders are permanently locked.
- Existing orders are not backfilled.
- Order management code is changed as little as possible; finance logic lives in separate finance files.

## Steps
1. Product cost and stock - DONE
2. Suppliers + Stock Purchases - DONE
3. Income and Expenses (categories, ads spend) - DONE
4. DISPATCHED status + auto stock/income/expense - DONE
5. Order returns - DONE
6. Reports (daily/weekly/monthly) - DONE

## Stack and structure
- Monorepo (`npm` workspaces):
  - `shared` (`@toms/shared`): Shared TypeScript interfaces and constants
  - `backend` (`@toms/backend`): Node.js, Express 4, Mongoose 8 (MongoDB Atlas), Zod, Vitest + Supertest
  - `frontend` (`@toms/frontend`): React 18, Vite, Tailwind CSS, React Hook Form + Zod, TanStack Table, Lucide icons, Vitest + Testing Library
  - `electron`: Electron 35 desktop wrapper

## Files changed / created
- Step 1:
  - `shared/src/types.ts` — added `ProductRecord` interface
  - `backend/src/models/Product.ts` — created `ProductModel` (`name`, `costPriceCents`, `stockQuantity`) and `serializeProduct`
  - `backend/src/validators/productValidators.ts` — created Zod schemas (`createProductSchema`, `updateProductSchema`)
  - `backend/src/routes/products.ts` — created `/api/v1/products` router (`GET`, `POST`, `PATCH`)
  - `backend/src/app.ts` — registered `/api/v1/products` router
  - `backend/src/__tests__/products.test.ts` — unit and route tests for products
  - `frontend/src/services/apiClient.ts` — added `ProductPayload`, `fetchProductsApi`, `createProductApi`, `updateProductApi`
  - `frontend/src/hooks/useTomsStore.ts` — added `catalogProducts`, `addCatalogProduct`, `updateCatalogProduct`
  - `frontend/src/components/products/ProductsView.tsx` — created Products list, search, create form, and edit modal
  - `frontend/src/components/layout/Sidebar.tsx` — added `Products` navigation item under Administration
  - `frontend/src/App.tsx` — wired `ProductsView` to the `products` section
  - `frontend/src/__tests__/ProductsView.test.tsx` — component tests for product list, validation, create, and edit
  - `frontend/src/__tests__/App.test.tsx` — mocked `fetchProductsApi` in existing App test suite
- Step 2:
  - `shared/src/types.ts` — added `SupplierRecord`, `PurchasePaymentStatus`, `StockPurchaseRecord`, `StockPurchaseListResponse`
  - `backend/src/models/Supplier.ts` — created `SupplierModel` (`name`, `phone`, `notes`, `isActive`) and `serializeSupplier`
  - `backend/src/models/StockPurchase.ts` — created `StockPurchaseModel` (`productId`, `supplierId`, `quantity`, `unitPriceCents`, `transportCostCents`, `totalCostCents`, `purchaseDate`, `paymentStatus`, `notes`) and `serializeStockPurchase`
  - `backend/src/validators/supplierValidators.ts` — created Zod schemas (`createSupplierSchema`, `updateSupplierSchema`)
  - `backend/src/validators/stockPurchaseValidators.ts` — created Zod schemas (`createStockPurchaseSchema`, `updateStockPurchaseSchema`, `stockPurchaseListQuerySchema`)
  - `backend/src/routes/suppliers.ts` — created `/api/v1/suppliers` router (`GET`, `POST`, `PATCH`)
  - `backend/src/routes/purchases.ts` — created `/api/v1/purchases` router (`GET`, `POST` with MongoDB transaction updating product stock & cost, `PATCH` restricted to `paymentStatus` & `notes`)
  - `backend/src/app.ts` — registered `/api/v1/suppliers` and `/api/v1/purchases`
  - `backend/src/__tests__/suppliersAndPurchases.test.ts` — backend unit and route tests for suppliers and purchases
  - `frontend/src/services/apiClient.ts` — added supplier and stock purchase API functions
  - `frontend/src/hooks/useTomsStore.ts` — added `suppliers`, `addSupplier`, `updateSupplier`
  - `frontend/src/components/finance/SuppliersView.tsx` — created Suppliers page (list, search, active/archived filter, create/edit, archive/restore)
  - `frontend/src/components/finance/StockPurchasesView.tsx` — created Stock Purchases page (create form with live total/unit cost preview, search, filters, sort, pagination, edit `paymentStatus`/`notes` modal)
  - `frontend/src/components/layout/Sidebar.tsx` — added `Finance` group with `Suppliers` and `Stock Purchases`
  - `frontend/src/App.tsx` — wired `SuppliersView` and `StockPurchasesView`
  - `frontend/src/__tests__/SuppliersAndPurchasesView.test.tsx` — component tests for SuppliersView and StockPurchasesView
  - `frontend/src/__tests__/App.test.tsx` — mocked `fetchSuppliersApi` in existing App test suite
- Step 3:
  - `shared/src/types.ts` — added `FinanceEntryType`, `FinanceEntrySource`, `FinanceCategoryRecord`, `FinanceEntryRecord`, `FinanceEntryListResponse`, `AdSpendRuleRecord`, `FinanceSettingsRecord`
  - `backend/src/models/FinanceCategory.ts` — created `FinanceCategoryModel` (unique per type, `isSystem`, `isActive`)
  - `backend/src/models/FinanceEntry.ts` — created `FinanceEntryModel` (`type`, `date` `"YYYY-MM-DD"`, `amountCents`, `category`, `note`, `source`, `orderId`, partial unique index for `AD_AUTO`)
  - `backend/src/models/AdSpendRule.ts` — created `AdSpendRuleModel` (single rule `key: 'DEFAULT'`)
  - `backend/src/models/FinanceSettings.ts` — created `FinanceSettingsModel` (`packagingCostCents`, `shippingFeeCents`)
  - `backend/src/services/categorySeeder.ts` — seeds system categories (`Ads`, `Packaging`, `Courier`, `Other`, `Order Sales`) and `Other Income`
  - `backend/src/services/adSpendScheduler.ts` — catch-up & 30-minute `setInterval` scheduler for `AD_AUTO` entries in `Asia/Colombo`
  - `backend/src/validators/financeValidators.ts` — Zod schemas for categories, entries, ad rule, and finance settings
  - `backend/src/routes/financeCategories.ts` — `/api/v1/finance/categories` (`GET`, `POST`, `PATCH`)
  - `backend/src/routes/financeEntries.ts` — `/api/v1/finance/entries` (`GET`, `POST`, `PATCH`, `DELETE`)
  - `backend/src/routes/financeAds.ts` — `/api/v1/finance/ads` (`GET /rule`, `PUT /rule`)
  - `backend/src/routes/financeSettings.ts` — `/api/v1/finance/settings` (`GET`, `PUT`)
  - `backend/src/app.ts` — registered `/api/v1/finance/*` routers
  - `backend/src/server.ts` — wired `startAdSpendScheduler()` on startup and cleanup on shutdown
  - `backend/src/__tests__/financeStep3.test.ts` — tests for category protection, entry CRUD/locking, ad scheduler catch-up/idempotency/pause, and settings
  - `frontend/src/services/apiClient.ts` — added finance categories, entries, ads, and settings API functions
  - `frontend/src/components/finance/FinanceEntriesView.tsx` — shared Income/Expenses view with category manager, filters, filtered total, create/edit/delete
  - `frontend/src/components/finance/AdvertisingView.tsx` — daily ad spend rule form (with past-date confirmation) and auto entries list
  - `frontend/src/components/finance/FinanceSettingsView.tsx` — packaging cost and shipping fee settings page
  - `frontend/src/components/layout/Sidebar.tsx` & `frontend/src/App.tsx` — added `Income`, `Expenses`, `Advertising`, `Finance Settings`
  - `frontend/src/__tests__/FinanceStep3Views.test.tsx` — component tests for Step 3 views
- Step 4:
  - `shared/src/constants.ts` & `shared/src/types.ts` — added `DISPATCHED` status, `financeRecorded`, `dispatchedAt`, `dispatched`/`dispatchedOrders`, `UnmatchedOrderProduct`
  - `backend/src/services/categorySeeder.ts` — added `Product Cost` system expense category
  - `backend/src/models/FinanceEntry.ts` — added partial unique index `{ source: 1, orderId: 1, category: 1 }` for `ORDER_DISPATCH`
  - `backend/src/models/Order.ts` — added `financeRecorded` and `dispatchedAt` fields
  - `backend/src/services/orderDispatchFinanceService.ts` — created `dispatchOrderWithFinance` (single MongoDB transaction for stock reduction + income/expense creation + order lock) and `assertOrderUpdateAllowed`
  - `backend/src/routes/orders.ts` & `backend/src/routes/dashboard.ts` — added `DISPATCHED` counts and wired `dispatchOrderWithFinance` + lock checks
  - `backend/src/routes/products.ts` — added `GET /api/v1/products/unmatched-order-names`
  - `backend/src/__tests__/orderDispatchFinance.test.ts` — tests for dispatch math, idempotency, product/stock checks, zero-cost skipping, rollback, locked orders, and unmatched product names
  - `frontend/src/components/ui/Badges.tsx`, `OrdersTable.tsx`, `OrderDetailModal.tsx`, `Sidebar.tsx`, `App.tsx`, `useTomsStore.ts`, `devSampleData.ts` — added `DISPATCHED` status, Dispatch button, and lock UI when `financeRecorded === true`
  - `frontend/src/services/apiClient.ts` & `frontend/src/components/products/ProductsView.tsx` — added unmatched order product names table
  - `frontend/src/__tests__/OrderDispatchLock.test.tsx`, `App.test.tsx`, `ProductsView.test.tsx` — frontend tests for dispatch lock and unmatched products
- Step 5:
  - `shared/src/constants.ts` & `shared/src/types.ts` — added `RETURNED` status, `RETURN_CONDITIONS`, `ReturnCondition`, `returnedAt`/`returnCondition`/`returnCourierFeeCents`/`returnNote`, `returned`/`returnedOrders`, `ORDER_RETURN` source, `isReversal`
  - `backend/src/models/Order.ts` — added `returnedAt`, `returnCondition`, `returnCourierFeeCents`, `returnNote`
  - `backend/src/models/FinanceEntry.ts` — added `ORDER_RETURN` source, `isReversal`, and partial unique index `{ source: 1, orderId: 1, category: 1, isReversal: 1 }` for `ORDER_RETURN`
  - `backend/src/services/categorySeeder.ts` — added `Return Courier` system expense category
  - `backend/src/services/orderDispatchFinanceService.ts` — updated `assertOrderUpdateAllowed` to lock `RETURNED` orders against all edits
  - `backend/src/services/orderReturnFinanceService.ts` — created `returnOrderWithFinance` (single MongoDB transaction for reversal entries, conditional stock/product-cost restore, return courier expense, and `RETURNED` order lock)
  - `backend/src/validators/orderValidators.ts` & `financeValidators.ts` — added `returnOrderSchema`, `returnCondition` list filter, and `ORDER_RETURN` source filter
  - `backend/src/routes/orders.ts`, `dashboard.ts`, `financeEntries.ts` — added `POST /api/v1/orders/:id/return`, `RETURNED` counts, signed `filteredTotalCents` subtracting `isReversal: true` entries, and `ORDER_RETURN` entry lock
  - `backend/src/__tests__/orderReturnFinance.test.ts` — tests for resellable/damaged return profit math, idempotency, non-dispatched guard, 0-fee skip, rollback, returned order lock, signed totals, and dashboard counts
  - `frontend/src/services/apiClient.ts`, `hooks/useTomsStore.ts`, `components/ui/Badges.tsx`, `Sidebar.tsx`, `App.tsx`, `OrdersTable.tsx`, `OrderFilterToolbar.tsx`, `OrderDetailModal.tsx`, `DashboardView.tsx`, `FinanceEntriesView.tsx` — added `Returned Orders` view, `Return Loss (Damaged)` badge & condition filter, `Mark as Returned` button + confirmation dialog, and reversal entry display
  - `frontend/src/__tests__/OrderDispatchLock.test.tsx`, `App.test.tsx`, `FinanceStep3Views.test.tsx` — updated and added Step 5 frontend tests
- Step 6:
  - `shared/src/types.ts` — added `ReportGroupBy`, `ReportCategoryTotal`, `ReportTimeSeriesBucket`, `FinanceReportSummary`
  - `backend/src/validators/financeValidators.ts` — added `financeReportQuerySchema` (validating calendar `YYYY-MM-DD`, `dateFrom <= dateTo`, `groupBy`)
  - `backend/src/services/financeReportService.ts` — created `getFinanceReportSummary` using MongoDB aggregations in integer cents and `Asia/Colombo` timezone
  - `backend/src/routes/financeReports.ts` & `backend/src/app.ts` — added and mounted `GET /api/v1/finance/reports/summary`
  - `backend/src/__tests__/financeReports.test.ts` — tests for profit/return-loss math, ads vs stock purchases, `Asia/Colombo` boundaries, zero-filled buckets, and query validation
  - `frontend/src/utils/colomboDates.ts` — `Asia/Colombo` date helpers and preset range calculators
  - `frontend/src/services/apiClient.ts` — added `fetchFinanceReportSummaryApi`
  - `frontend/src/components/finance/ReportsView.tsx` — created Reports page (presets, grouping toggle, summary cards, category tables, time series table + bar chart, CSV export)
  - `frontend/src/components/dashboard/DashboardView.tsx` — added `Today's Profit`, `This Month's Profit`, and `Stock Value` finance cards
  - `frontend/src/components/layout/Sidebar.tsx` & `frontend/src/App.tsx` — added `Reports` under Finance
  - `frontend/src/__tests__/ReportsView.test.tsx` — tests for `ReportsView` and `DashboardView` finance cards
- Refinements (Product Selling Price, Double-Counting Guard, Ad Campaign Budgets):
  - `shared/src/types.ts` — added `sellingPriceCents` to `ProductRecord`, `campaignId`/`campaignName` to `FinanceEntryRecord`, and `AdCampaignBudgetRecord`
  - `backend/src/models/Product.ts`, `backend/src/validators/productValidators.ts` — added `sellingPriceCents` (default `0`, integer `>= 0`); made `costPriceCents` and `stockQuantity` optional with default `0` on create while still accepting them on API
  - `backend/src/services/orderDispatchFinanceService.ts` — fallback to `product.sellingPriceCents * quantity` when `order.orderAmount` is `0`, write resolved `orderAmount` back to the order in the same transaction, and block dispatch (`400 NO_SELLING_PRICE`) if both are `0`
  - `backend/src/models/AdCampaignBudget.ts` — created `AdCampaignBudgetModel` (`campaignName`, `totalBudgetCents`, `days`, `startDate`, `isActive`, `lastGeneratedDate`, `note`)
  - `backend/src/models/FinanceEntry.ts`, `backend/src/config/database.ts` — added `campaignId` & `campaignName`, updated `AD_AUTO` partial unique index to `{ source: 1, date: 1, campaignId: 1 }`, and added `ensureAdAutoIndexMigration()` to safely drop the legacy `{ source: 1, date: 1 }` index on connect/catch-up
  - `backend/src/services/adSpendScheduler.ts`, `backend/src/validators/financeValidators.ts`, `backend/src/routes/financeAds.ts` — added campaign budget catch-up (remainder cents on last day, auto-stop after last day, pause/resume) and `/api/v1/finance/ads/campaigns` routes
  - `frontend/src/components/products/ProductsView.tsx` — removed cost/stock from create form (with Stock Purchases hint), made cost/stock read-only in edit modal, added editable `sellingPriceCents` to create/edit and product list
  - `frontend/src/components/finance/AdvertisingView.tsx`, `frontend/src/services/apiClient.ts` — added Campaign Budget section alongside Daily Rule, campaign list with pause/resume, and labeled `Daily Rule` vs campaign name in entries list
  - `backend/src/__tests__/products.test.ts`, `orderDispatchFinance.test.ts`, `financeStep3.test.ts`, `frontend/src/__tests__/ProductsView.test.tsx`, `FinanceStep3Views.test.tsx`, `SuppliersAndPurchasesView.test.tsx` — updated and added tests

## API routes
- Step 1:
  - `GET /api/v1/products` — list all products sorted by name
  - `POST /api/v1/products` — create a product (`name`, `costPriceCents` int >= 0, `stockQuantity` int >= 0)
  - `PATCH /api/v1/products/:id` — update product (`name`, `costPriceCents`, `stockQuantity`)
- Step 2:
  - `GET /api/v1/suppliers` — list suppliers (optional `?activeOnly=true`)
  - `POST /api/v1/suppliers` — create supplier (`name`, optional `phone`, `notes`)
  - `PATCH /api/v1/suppliers/:id` — update supplier or archive/restore (`isActive`)
  - `GET /api/v1/purchases` — paginated stock purchases with `search`, `supplierId`, `productId`, `dateFrom`, `dateTo`, `sortBy`, `page`, `limit`
  - `POST /api/v1/purchases` — create purchase inside a MongoDB transaction; increments `Product.stockQuantity` and sets `Product.costPriceCents = Math.round(unitPriceCents + transportCostCents / quantity)`
  - `PATCH /api/v1/purchases/:id` — update only `paymentStatus` and `notes` (no delete route)
- Step 3:
  - `GET /api/v1/finance/categories` — list categories (seeds defaults on first call; optional `?type=`, `?activeOnly=true`)
  - `POST /api/v1/finance/categories` — create custom category
  - `PATCH /api/v1/finance/categories/:id` — rename/archive custom category (`403` for system categories)
  - `GET /api/v1/finance/entries` — paginated list (`type`, `search`, `category`, `source`, `dateFrom`, `dateTo`, `sortBy`, `page`, `limit`) + `filteredTotalCents`
  - `POST /api/v1/finance/entries` — create `MANUAL` entry (validates active category)
  - `PATCH /api/v1/finance/entries/:id` — edit `MANUAL` or `AD_AUTO` (amount/note only); `403` for `ORDER_DISPATCH`
  - `DELETE /api/v1/finance/entries/:id` — delete `MANUAL` or `AD_AUTO`; `403` for `ORDER_DISPATCH`
  - `GET /api/v1/finance/ads/rule` & `PUT /api/v1/finance/ads/rule` — read/update daily ad spend rule and run catch-up
  - `GET /api/v1/finance/ads/campaigns`, `POST /api/v1/finance/ads/campaigns`, `PUT /api/v1/finance/ads/campaigns/:id` — list/create/update campaign ad budgets and run catch-up
  - `GET /api/v1/finance/settings` & `PUT /api/v1/finance/settings` — read/update `packagingCostCents` and `shippingFeeCents`
- Step 4:
  - `GET /api/v1/products/unmatched-order-names` — list distinct order product names with no trimmed, case-insensitive match in `ProductModel`
  - `PATCH /api/v1/orders/:id` — triggers `dispatchOrderWithFinance` on transition to `DISPATCHED`; blocks locked edits when `financeRecorded === true`
- Step 5:
  - `POST /api/v1/orders/:id/return` — marks a `DISPATCHED` (`financeRecorded: true`) order as `RETURNED` inside a single MongoDB transaction with `condition` (`RESELLABLE` | `DAMAGED`), `returnCourierFeeCents`, and optional `note`
- Step 6:
  - `GET /api/v1/finance/reports/summary` — read-only report summary (`dateFrom`, `dateTo`, optional `groupBy=day|week|month`) returning totals, category breakdowns, order/return counts, return loss, stock purchases (info only), current stock value, and zero-filled time series

## Decisions and open issues
- Step 1:
  - No standalone `Product` model existed previously (`Order.product` is a plain `string`), so a dedicated `products` collection and `Products` page were added without altering `Order` behavior or Excel import/export flows.
  - `costPriceCents` is stored strictly as a non-negative integer (LKR cents); the UI accepts LKR decimal input (up to 2 decimal places) and converts to integer cents via `Math.round(Number(val) * 100)`.
  - In `useTomsStore`, the catalog list is named `catalogProducts` to avoid colliding with the existing `products: string[]` order-filter list.
- Step 2:
  - `POST /api/v1/purchases` uses `mongoose.startSession()` + `withTransaction()` (requires a MongoDB Atlas replica set, which Atlas provides by default).
  - Archived suppliers (`isActive: false`) are excluded from the purchase form dropdown and rejected on the backend with `400 ARCHIVED_SUPPLIER`.
  - Purchases do not create expense entries yet; Step 3 will define how expenses are recorded.
- Step 3:
  - Dates on `FinanceEntry` and `AdSpendRule` are stored as `"YYYY-MM-DD"` strings in `Asia/Colombo` to avoid timezone shifts.
  - `lastGeneratedDate` on `AdSpendRule` is the source of truth for catch-up; deleted `AD_AUTO` entries are not re-created, and resuming from pause sets `lastGeneratedDate` to yesterday so paused days are not backfilled.
  - Partial unique index `{ source: 1, date: 1 }` (`source: 'AD_AUTO'`) + in-process lock prevent duplicate ad entries on concurrent or repeated runs.
- Step 4:
  - Order selling amount uses `order.orderAmount` (LKR, converted to `Math.round(orderAmount * 100)` cents) and `order.quantity`.
  - Excel import (`importService.ts`) has no `status` mapping and hardcodes `status: 'PENDING'`, so imports never trigger finance entries or stock reductions.
  - No bulk status change endpoint exists in the app today; status changes happen per order via `PATCH /api/v1/orders/:id`.
- Step 5:
  - Reversal entries keep `amountCents > 0` with `isReversal: true` and `source: 'ORDER_RETURN'`; `GET /api/v1/finance/entries` subtracts `isReversal: true` amounts when computing `filteredTotalCents`.
  - Damaged returns are marked directly on the order (`returnCondition: 'DAMAGED'`) and surfaced via a `Return Loss (Damaged)` badge and condition filter rather than creating a 0-amount expense entry.
  - Once `RETURNED`, an order is permanently locked against all edits and status changes.
- Step 6:
  - Reports are strictly read-only MongoDB aggregations in integer cents using `Asia/Colombo` dates; stock purchases are shown as information only and excluded from expenses/profit.
  - Time series buckets (`day`, ISO Monday-start `week`, `month`) are zero-filled on the server so charts and tables always show continuous periods.
  - Profit bar chart on the Reports page uses lightweight Tailwind bars with zero new chart dependencies.
- Refinements:
  - Product create/edit UI hides/locks `costPriceCents` and `stockQuantity` so stock and cost are only modified via Stock Purchases, dispatch, and returns, preventing double counting.
  - Orders imported without price (`orderAmount === 0`) resolve `product.sellingPriceCents * quantity` on dispatch and write `orderAmount` back to the order in the same transaction; dispatch is blocked if both are `0`.
  - `AD_AUTO` partial unique index migrated safely from `{ source, date }` to `{ source, date, campaignId }` via `ensureAdAutoIndexMigration()`, allowing daily-rule (`campaignId: null`) and campaign entries on the same day while preventing duplicates within each source.
  - Campaign budgets split `totalBudgetCents` across `days` in integer cents, assign `totalBudgetCents % days` to the final day, and auto-deactivate after the last day.

## SQLite Phase B (DB Foundation & Seeders)
- Installed `better-sqlite3`, `drizzle-orm`, `@types/better-sqlite3`, and `drizzle-kit` in `@toms/backend`.
- Created `backend/drizzle.config.ts`, `backend/src/db/schema.ts` (14 SQLite tables with `TEXT` UUID primary keys, `COLLATE NOCASE` unique indexes, non-unique `orders.dedupe_key`, `ON DELETE RESTRICT` on `finance_entries.order_id`, and 4 partial unique indexes on `finance_entries`), and initial migration `backend/src/db/migrations/0000_ancient_shape.sql`.
- Created `backend/src/db/client.ts` (`initSqliteDatabase`, `getDb`, `closeSqliteDatabase`, `createInMemoryTestDb`) with `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, and automatic Drizzle migrations; added `TOMS_DB_PATH` to `backend/src/config/env.ts` and wired `initSqliteDatabase` in `backend/src/server.ts`.
- Added SQLite seeders (`seedDefaultFinanceCategoriesSqlite`, `seedLocationsIfEmptySqlite`) alongside existing Mongoose seeders; all existing routes/services remain on Mongoose until Phases C–E.
- Added `backend/src/__tests__/sqliteFoundation.test.ts` (in-memory SQLite migration, constraints, and seeder tests).

## SQLite Phase C (Orders, Locations, Import/Export, Dashboard, Backup)
- Added `requireSqlite` middleware and SQLite repositories: `backend/src/db/repositories/ordersRepo.ts`, `locationsRepo.ts`, `importsRepo.ts`, `exportsRepo.ts`.
- Migrated `orders.ts`, `locations.ts`, `imports.ts`, `exports.ts`, `dashboard.ts`, `backup.ts`, `importService.ts`, and `exportService.ts` from Mongoose to SQLite (preserving `updatedDate`, `version` optimistic locking, `orderAmount` rupees conversion, pagination/filters/priority sorting, and transactional import/export batches).
- Per Option A, `PATCH /api/v1/orders/:id` (`status: 'DISPATCHED'`) and `POST /api/v1/orders/:id/return` return `503 DISPATCH_RETURN_MIGRATION_PENDING` until Phase E; `orderDispatchFinance.test.ts` and `orderReturnFinance.test.ts` are temporarily skipped (`TODO Phase E`).
- Converted `ordersAndModels.test.ts`, `importService.test.ts`, and `exportService.test.ts` to in-memory SQLite (`initSqliteDatabase(':memory:')`).

## SQLite Phases D+E (Products, Suppliers, Purchases, Finance, Dispatch/Return, Reports)
- Part 1 DONE: Migrated Products (incl. `unmatched-order-names`), Suppliers, and Stock Purchases (with synchronous `db.transaction` updating stock + latest cost) to SQLite.
- Part 2 DONE: Migrated Finance Categories, Settings, Entries (signed `filteredTotalCents`), Ad Spend Rule + Campaign Budgets, and `adSpendScheduler` (`onConflictDoNothing` + partial unique indexes) to SQLite.
- Part 3 DONE: Migrated `orderDispatchFinanceService` and `orderReturnFinanceService` to synchronous SQLite transactions, removed `503 DISPATCH_RETURN_MIGRATION_PENDING`, and re-enabled dispatch/return tests on in-memory SQLite.
- Part 4 DONE: Migrated `financeReportService` and `/api/v1/finance/reports/summary` (signed totals, Asia/Colombo date conversion, day/week/month buckets, return loss, stock value) to SQLite.
- Part 5 DONE: Removed Mongoose usage from `server.ts`, `health.ts`, `categorySeeder.ts`, `locationSeeder.ts`, and all backend tests (only `system.ts` `/database/connect`, legacy `models/`, and `mongoose` package remain for Phase F cleanup).

## SQLite Phase F (Final Cleanup, Packaging, & Backup)
- Part 1 DONE: Uninstalled `mongoose`, deleted `backend/src/models/` and `backend/src/config/database.ts`, removed `MONGODB_URI` and `POST /api/v1/system/database/connect`, removed MongoDB Atlas URI UI/IPC/securityManager parts (keeping PIN lock).
- Part 2 DONE: Updated `electron/main/backendManager.ts` to pass `TOMS_DB_PATH = path.join(app.getPath('userData'), 'toms.db')` with no Atlas startup config.
- Part 3 DONE: Updated `electron-builder.yml` with `asarUnpack` for `better-sqlite3`, `bindings`, and `file-uri-to-path`, plus `backend/dist/db/migrations/**/*`.
- Part 4 DONE: Added `rebuild:node` and `rebuild:electron` scripts to root `package.json` and documented when to run each in `README.md`.
- Part 5 DONE: Added `POST /api/v1/backup/sqlite` (`better-sqlite3` `.backup()`), `toms:select-backup-save-path` Electron save dialog, "Backup now" button in Settings, and manual restore instructions.
- Part 6 DONE: Pruned extraneous root `drizzle-orm` so only `@toms/backend`'s `drizzle-orm@0.45.4` remains.
- Part 7 DONE: Updated `docs/ARCHITECTURE.md` and `docs/BUSINESS_RULES.md` to reflect SQLite instead of MongoDB.
- Part 8 DONE: Updated `electron-builder.yml` and root `package.json` `dependencies` so `@toms/shared`, `backend/node_modules/drizzle-orm`, and all backend runtime `node_modules` are packaged into `app.asar` (and `better-sqlite3` unpacked).

## PrivateProfit Rebranding & Onboarding
- Branding & Assets DONE: Rebranded app to PrivateProfit (by KaniBiz), removed TikTok/SQLite UI labels, localized placeholders, kept `@toms/*`, `toms.db`, and dev `userData` (`toms-monorepo`), and wired placeholder `assets/icon.*` and `assets/kanibiz-logo.png`.
- Profile API & Migration DONE: Added `app_profile` SQLite table (`0001_app_profile.sql`) and `GET/PUT /api/v1/profile` + `POST/DELETE /api/v1/profile/logo` (2MB PNG/JPG in `userData`) with tests.
- Settings, About & Navigation DONE: Replaced Database & Runtime with Data & Backup, added Company Profile editor, About page (`0775397531` / `kanishkatharuka500@gmail.com`), and sidebar "Powered by KaniBiz" link.
- Setup Wizard & Empty States DONE: Added first-run Setup Wizard (PIN, company name/logo, finance defaults) and friendly empty states with actions across Orders, Products, Suppliers/Purchases, Finance entries, and Reports.

## Dashboard Rebuild (Phase 1)
- Migration & Settings DONE: Added `low_stock_threshold` (default `5`) to `finance_settings` via `0002_low_stock_threshold.sql` and exposed `lowStockThreshold` in `GET/PUT /api/v1/finance/settings`.
- Dashboard Backend DONE: Added `GET /api/v1/dashboard/overview?from=&to=` via `dashboardService.ts` reusing `financeReportService` and Asia/Colombo SQL aggregations.
- Dashboard UI DONE: Rebuilt `DashboardView.tsx` with Colombo date selector, Needs attention panel, Order & Money KPIs with previous-period deltas, and 4 Recharts/funnel visualizations.
- Settings UI DONE: Added `Low stock alert level` (integer >= 0) field to `FinanceSettingsView.tsx`.
- Tests & Verification DONE: Added backend `dashboardOverview.test.ts` and frontend `DashboardView.test.tsx`; updated `FinanceStep3Views.test.tsx`, `OrderDispatchLock.test.tsx`, `App.test.tsx`, and `ReportsView.test.tsx`.

## UI Redesign (Shell, Dashboard, Orders, Design System)
- Design System & Theme DONE: Centralized CSS tokens (`#ed352b` brand accent, charcoal primary buttons, `#b91c1c` destructive), local `@fontsource/inter`, Light/Dark/System `ThemeProvider` + no-flash script, and UI primitives (`Button`, `Card`, `Badge`, `Tabs`, `Dialog`/`Drawer`, `Dropdown`, `Tooltip`, `Table`, `Toast`, `Skeleton`, `EmptyState`, `PageHeader`, `StatCard`, `ThemeToggle`).
- Shell & PIN Lock DONE: Collapsible/auto-collapsing `Sidebar` with accent indicator and neutral count badges, slim sticky `TopHeader` with API/DB status dot + company menu, and restyled `PinLockScreen`.
- Dashboard & Orders DONE: Redesigned `DashboardView` with `StatCard` sparklines and lazy-loaded theme-aware Recharts (`DashboardCharts.tsx`), modern `OrdersTable` with density toggle, sticky `Customer` column, one-line `Phone` cell + copy, persisted `Columns` customization (`orderColumns.ts`), and restyled `CreateOrderModal` / `OrderDetailModal`.
- Dashboard Drawer Refinement DONE: Replaced inline Needs attention card with header bell button + count badge opening a 400px right-side drawer (`Dialog` focus trap, Esc/backdrop close).
- Orders Toolbar Refinement DONE: Consolidated title, search, product filter, density, columns, filter chevron (with persisted collapsible panel & active count), and Add Manual Order onto one responsive row.
- Sidebar Typography Refinement DONE: Tuned sidebar width (`244px`), `13px/500` nav labels without truncation, `11px` section/badge text, and `34px` item height.
- Reports Chart & Layout DONE: Replaced `ReportsView` bar list with `ProfitOverTimeChart` (300px Recharts net profit bars + cumulative line + zero line), auto-bucketing (`<=31d` daily, `<=120d` weekly, else monthly), 4 top KPI cards, and `Periods`/`Categories`/`Returns & Loss`/`Stock` tabs.
- Period Table & List Scroll DONE: Added `Show empty periods` toggle (off by default) with `max-h-[420px]` sticky header/totals on Reports, viewport-based `max-h` internal scroll + sticky headers across list tables, and default page size `25` (`25/50/100`) on Orders.

## PrivateProfit Full Rename & Legacy Migration
- Packages & Env DONE: Renamed workspaces to `@privateprofit/*` and root `privateprofit`, updated `electron-builder.yml`, `vite`/`vitest`/`tsconfig`, `.env*`, and `PRIVATEPROFIT_*` env vars.
- DB, Electron & IPC DONE: Switched DB to `privateprofit.db`, set `app.setName('PrivateProfit')` unconditionally, and renamed IPC channels/preload bridge to `privateProfitAPI` / `privateprofit:*`.
- Frontend & Exports DONE: Renamed `usePrivateProfitStore`, `privateprofit_*` storage keys, `STANDARD_PRIVATEPROFIT` export format, and `PrivateProfit_*` default export/backup filenames.
- Legacy Migration DONE: Added `electron/main/migration.ts` (non-destructive copy of legacy `toms.db`, `toms-security.json`, and company logo) and `frontend/src/utils/storageMigration.ts` (`toms*` -> `privateprofit*` localStorage keys).
