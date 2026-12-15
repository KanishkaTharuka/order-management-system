# TOMS — Architecture

This document describes what the code actually does today. It was written by
reading the code, not by guessing. Money means Sri Lankan rupees (LKR) unless
a field name ends in `Cents`.

## 1. Folder structure

This is an npm-workspaces monorepo. The root `package.json` lists four
workspaces: `shared`, `backend`, `frontend`, `electron`.

```text
order-management-system/
  package.json            Root scripts (build/test/dev), shared dev tools
  electron-builder.yml    Windows NSIS (.exe) and macOS DMG packaging
  resources/              App icons (icon.ico, icon.png)
  docs/samples/           Sample import files (pre-existing, not part of the app)

  shared/                 @toms/shared — code shared by every other workspace
    src/constants.ts        Status/priority/call-outcome enums, labels, defaults
    src/types.ts            All API record/response interfaces
    src/locationsSeed.ts    Built-in Sri Lanka province/district/city seed data
    src/index.ts            Re-exports the three files above

  backend/                @toms/backend — local Node/Express API server
    src/server.ts           Starts HTTP server, connects MongoDB, starts ad scheduler
    src/app.ts              Express app: CORS, token auth, mounts every /api/v1 router
    src/config/             env.ts (Zod env parsing), database.ts (Mongoose connect)
    src/models/             13 Mongoose models (see section 3)
    src/routes/             One router file per API area (see section 4)
    src/services/           Business logic: import, export, dispatch, return,
                            ad scheduler, category/location seeding, reports
    src/validators/         Zod request schemas
    src/middleware/         Bearer-token auth, require-database, error handler
    src/db/schema.ts        Drizzle/SQLite schema — see "Questions / Possible issues"
    src/__tests__/          Vitest + Supertest tests

  frontend/               @toms/frontend — React web UI (runs inside Electron)
    src/App.tsx             Section switching (state-based, no router library)
    src/main.tsx            React entry point
    src/components/
      orders/                 Orders table, filter toolbar, create/edit modal
      products/               Products page (cost, selling price, stock)
      finance/                Suppliers, Stock Purchases, Income/Expenses,
                              Advertising, Finance Settings, Reports pages
      import-export/          Import Orders and Export Excel pages
      dashboard/              Dashboard with order counts + finance cards
      locations/              Location management page
      layout/                 Sidebar and top header
      settings/               Settings page (PIN, Atlas URI, backup)
      auth/                   PIN lock screen
      ui/                     Badges, buttons, dialogs, toasts, form controls
    src/hooks/useTomsStore.ts Global app state and all API-calling actions
    src/services/apiClient.ts Typed fetch functions for every backend route
    src/utils/                colomboDates.ts (Asia/Colombo dates), formatters.ts
    src/data/devSampleData.ts Sample data used in dev/tests
    src/__tests__/            Vitest + Testing Library component tests

  electron/               @toms/electron — desktop wrapper
    main/main.ts            Main window, IPC handlers (PIN, file dialogs, config)
    main/backendManager.ts  Starts the Express backend as a child utility process
    main/securityManager.ts PIN hash (scrypt) stored via OS safeStorage, Atlas URI storage
    preload/preload.ts      contextBridge API exposed to the renderer (tomsAPI)
```

How the pieces talk to each other:

- The React frontend never talks to MongoDB directly. It calls the local
  Express backend over HTTP on `127.0.0.1` with a per-session Bearer token.
- In packaged mode Electron starts the compiled backend itself
  (`UtilityProcess`), chooses a free local port, and generates a random
  32-byte token. In dev mode (`npm run dev`) the backend runs separately
  with `tsx watch` and the token comes from `.env`.
- The backend must be connected to MongoDB Atlas for almost every route.
  If it is not connected, routes return HTTP 503 (`DATABASE_UNAVAILABLE` or
  `DATABASE_NOT_CONFIGURED`) instead of crashing.
- `GET /api/health` is the only public route (used by Electron to wait for
  the backend). Every `/api/v1/...` route requires
  `Authorization: Bearer <token>`; the token is compared in constant time.
- There is no response envelope. Success responses return the payload
  directly. Errors return `{ "error": "<CODE>", "message": "<text>" }` with
  a matching HTTP status (400 validation, 401 bad token, 403 locked,
  404 not found, 409 duplicate/version conflict, 503 no database).

## 2. Tech stack and versions

Versions below are the ranges written in each workspace's `package.json`.

| Area | Technology | Version in package.json |
| --- | --- | --- |
| Root | TypeScript | `^5.8.2` |
| Root | Electron + electron-builder | `^35.1.5`, `^25.1.8` |
| Root | concurrently, cross-env, wait-on | `^9.1.2`, `^7.0.3`, `^8.0.3` |
| shared | Zod | `^3.24.2` |
| backend | Node.js + Express | Express `^4.21.2` |
| backend | Mongoose (MongoDB Atlas) | `^8.12.1` |
| backend | Zod (validation) | `^3.24.2` |
| backend | ExcelJS (export), SheetJS `xlsx` (import) | `^4.4.0`, `^0.18.5` |
| backend | helmet, cors, dotenv | `^8.1.0`, `^2.8.5`, `^16.4.7` |
| backend | Vitest + Supertest, tsx | `^3.0.9`, `^7.0.0`, `^4.19.3` |
| frontend | React / ReactDOM | `^18.3.1` |
| frontend | Vite + @vitejs/plugin-react | plugin `^4.3.4` (see issues) |
| frontend | Tailwind CSS (postcss, autoprefixer) | `^3.4.17` |
| frontend | React Hook Form + @hookform/resolvers, Zod | `^7.54.2`, `^4.1.3`, `^3.24.2` |
| frontend | TanStack Table, Lucide icons | `^8.21.2`, `^0.475.0` |
| frontend | Vitest + Testing Library, jsdom | `^3.0.9`, `^16.2.0` / `^6.6.3` |
| electron | Electron, @types/node | `^35.1.5`, `^22.13.10` |

README states Node v20+ is required (tested on Node v24). No `engines`
field is set in any `package.json`.

Default local addresses (from `shared/src/constants.ts` and workspace
scripts): backend `127.0.0.1:43110`, Vite dev server
`http://localhost:5173`. Environment variables are defined in
`backend/src/config/env.ts`: `NODE_ENV`, `BACKEND_HOST`, `BACKEND_PORT`,
`TOMS_API_TOKEN` (min 12 chars), `CORS_ORIGINS`, `MONGODB_URI`.

## 3. Database models (MongoDB / Mongoose)

The live database is MongoDB Atlas via Mongoose models in
`backend/src/models/`. All models use Mongoose `timestamps`
(`createdAt` / `updatedAt`), except `Order`, which maps `updatedAt` to a
field named `updatedDate`.

### Unique indexes at a glance

| Collection | Unique rule |
| --- | --- |
| `products` | `name` unique, case-insensitive collation (`en`, strength 2) |
| `suppliers` | `name` unique, case-insensitive |
| `finance_categories` | `{type, name}` unique, case-insensitive on name |
| `finance_entries` | Partial unique `{source, date, campaignId}` when `source = AD_AUTO` |
| `finance_entries` | Partial unique `{source, orderId, category}` when `source = ORDER_DISPATCH` |
| `finance_entries` | Partial unique `{source, orderId, category, isReversal}` when `source = ORDER_RETURN` |
| `finance_settings` | `key` unique (the single row uses `key: 'DEFAULT'`) |
| `ad_spend_rules` | `key` unique (single row, `key: 'DEFAULT'`) |
| `locations` | `{district, city}` unique, case-insensitive |
| `mapping_presets` | `name` unique |
| `orders`, `stock_purchases`, `import_batches`, `export_batches`, `ad_campaign_budgets` | No unique index (see details below) |

Partial unique indexes only apply to documents matching the filter, so
`MANUAL` finance entries are never blocked by them.

### orders — `backend/src/models/Order.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `orderId` | String, required, trimmed | External/TikTok order id. **Not unique** (plain index only) |
| `dedupeKey` | String, required, trimmed | SHA-256 hash (32 hex chars) of `orderId\|phone\|product`. **Not unique** (plain index only) |
| `customerName`, `phoneNumber`, `address`, `province`, `district`, `city`, `product` | String, required, trimmed | `phoneNumber` is a string to keep leading zeros |
| `secondaryPhoneNumber` | String | default `''` |
| `quantity` | Number, required, min 1 | |
| `orderAmount` | Number (LKR float), required, min 0 | The one money field **not** in cents |
| `status` | String enum | `PENDING` default; values: `PENDING`, `CONTACTING_CUSTOMER`, `CONFIRMED`, `DISPATCHED`, `RETURNED`, `CANCELLED` |
| `priority` | String enum | `MEDIUM` default; `HIGH` / `MEDIUM` / `LOW` |
| `callOutcome` | String enum | `NONE` default; `NONE`, `ANSWERED`, `NO_ANSWER`, `NUMBER_UNAVAILABLE`, `CALL_BACK_LATER`, `CUSTOMER_REQUESTED_CHANGES`, `OTHER` |
| `notes` | String | default `''` |
| `cancellationReason` | String, optional | |
| `cancelledAt` | Date | default null |
| `importBatchId` | ObjectId ref `ImportBatch` | default null |
| `importedDate` | Date | default now |
| `lastExportBatchId` | ObjectId ref `ExportBatch` | default null |
| `exportedAt` | Date | default null |
| `financeRecorded` | Boolean, required | default `false`; set `true` once on dispatch |
| `dispatchedAt` | Date | default null |
| `returnedAt` | Date | default null |
| `returnCondition` | String enum or null | `RESELLABLE` / `DAMAGED`, default null |
| `returnCourierFeeCents` | Number, min 0, integer cents | default null |
| `returnNote` | String | default `''` |
| `version` | Number, required, min 1 | default 1; incremented on every update (optimistic locking) |

Indexes (all non-unique): `{status, priority, district, city, importedDate:-1}`,
`{updatedDate:-1}`, `{phoneNumber}`, `{orderId}`, `{dedupeKey}`.

Relations: `importBatchId` → ImportBatch, `lastExportBatchId` →
ExportBatch. There is **no** product reference: `product` is a plain name
string that is matched to a `Product` by name (trimmed, case-insensitive)
only at dispatch/return time.

### products — `backend/src/models/Product.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `name` | String, required, trimmed, max 120 (Zod) | **Unique, case-insensitive** |
| `costPriceCents` | Number, integer ≥ 0 | default 0. Latest purchase cost per unit (see BUSINESS_RULES) |
| `sellingPriceCents` | Number, integer ≥ 0 | default 0. Used only as a dispatch fallback |
| `stockQuantity` | Number, integer ≥ 0 | default 0 |

No relations stored on the product. Orders link to it by name only.

### suppliers — `backend/src/models/Supplier.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `name` | String, required, trimmed, max 120 (Zod) | **Unique, case-insensitive** |
| `phone` | String | default `''` |
| `notes` | String | default `''` |
| `isActive` | Boolean, required | default `true`; `false` means archived |

Extra index: `{isActive, name}` (non-unique).

### stock_purchases — `backend/src/models/StockPurchase.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `productId` | ObjectId ref `Product`, required | |
| `productName` | String, required, trimmed | Name copied at purchase time (snapshot) |
| `supplierId` | ObjectId ref `Supplier`, required | |
| `supplierName` | String, required, trimmed | Name copied at purchase time (snapshot) |
| `quantity` | Number, integer ≥ 1 | |
| `unitPriceCents` | Number, integer ≥ 0 | |
| `transportCostCents` | Number, integer ≥ 0 | default 0 |
| `totalCostCents` | Number, integer ≥ 0, required | Computed by server: `quantity × unitPriceCents + transportCostCents` |
| `purchaseDate` | Date, required | Stored at Colombo midnight `+05:30` when given as `YYYY-MM-DD` |
| `paymentStatus` | String enum | `PAID` default; `PAID` / `UNPAID` |
| `notes` | String | default `''` |

Indexes (non-unique): `{purchaseDate:-1, createdAt:-1}`,
`{productId, purchaseDate:-1}`, `{supplierId, purchaseDate:-1}`.
No unique index, so the same purchase can be recorded twice.

### finance_categories — `backend/src/models/FinanceCategory.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `type` | String enum, required | `INCOME` or `EXPENSE` |
| `name` | String, required, trimmed, max 60 (Zod) | Unique per type, case-insensitive |
| `isSystem` | Boolean, required | default `false` |
| `isActive` | Boolean, required | default `true` |

Seeded system categories (created lazily by `categorySeeder.ts`):
EXPENSE `Ads`, `Product Cost`, `Packaging`, `Courier`, `Return Courier`,
`Other` (all system), INCOME `Order Sales` (system), INCOME
`Other Income` (**not** system — see issues).

### finance_entries — `backend/src/models/FinanceEntry.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `type` | String enum, required | `INCOME` / `EXPENSE` |
| `date` | String, required | `"YYYY-MM-DD"` in Asia/Colombo (regex-validated) |
| `amountCents` | Number, integer > 0, required | Always positive; reversals use `isReversal` instead of a negative amount |
| `category` | String, required, trimmed | Category **name** (no ObjectId). Matched case-insensitively when created manually or by services |
| `note` | String | default `''` |
| `source` | String enum, required | `MANUAL` default; also `AD_AUTO`, `ORDER_DISPATCH`, `ORDER_RETURN` |
| `orderId` | ObjectId ref `Order` | default null |
| `campaignId` | ObjectId ref `AdCampaignBudget` | default null; null for the daily ad rule |
| `campaignName` | String | default `''` |
| `isReversal` | Boolean, required | default `false` |

Indexes: `{type, date:-1, createdAt:-1}`, `{type, category, date:-1}`
(non-unique), plus the three partial unique indexes in the table above.
`ensureAdAutoIndexMigration()` drops an older `{source, date}` unique
index if it exists and recreates indexes; it runs on DB connect and at
the start of ad catch-up.

### finance_settings — `backend/src/models/FinanceSettings.ts`

Single-row settings (`key: 'DEFAULT'`, unique).

| Field | Type | Default / rule |
| --- | --- | --- |
| `key` | String, required, unique | `'DEFAULT'` |
| `packagingCostCents` | Number, integer ≥ 0 | default 0; one value used for every dispatched order |
| `shippingFeeCents` | Number, integer ≥ 0 | default 0; one courier fee used for every dispatched order |

### ad_spend_rules — `backend/src/models/AdSpendRule.ts`

Single daily ad-spend rule (`key: 'DEFAULT'`, unique).

| Field | Type | Default / rule |
| --- | --- | --- |
| `key` | String, required, unique | `'DEFAULT'` |
| `dailyAmountCents` | Number, integer ≥ 0 | default 0 |
| `startDate` | String, required | `"YYYY-MM-DD"` |
| `isActive` | Boolean, required | default `false` |
| `lastGeneratedDate` | String or null | default null; last date an `AD_AUTO` entry was generated |
| `note` | String | default `''`; copied to generated entries |

### ad_campaign_budgets — `backend/src/models/AdCampaignBudget.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `campaignName` | String, required, trimmed, max 120 | Not unique |
| `totalBudgetCents` | Number, integer > 0 | Also ≥ `days` (Zod rule: at least 1 cent per day) |
| `days` | Number, integer ≥ 1 | |
| `startDate` | String, required | `"YYYY-MM-DD"`; end date = start + days − 1 (computed in serializer) |
| `isActive` | Boolean, required | default `true`; set `false` automatically after the last day is generated |
| `lastGeneratedDate` | String or null | default null |
| `note` | String | default `''` |

### locations — `backend/src/models/Location.ts`

| Field | Type | Default / rule |
| --- | --- | --- |
| `province`, `district`, `city` | String, required, trimmed | `{district, city}` unique, case-insensitive |
| `isActive` | Boolean, required | default `true` |

Seeded once from `shared/src/locationsSeed.ts` when the collection is
empty (on DB connect and on `GET /api/v1/locations`).

### import_batches — `backend/src/models/ImportBatch.ts`

`importedAt` Date (default now), `sourceFilename` String required,
`sheetName` String required, `columnMappingUsed` Mixed (default `{}`),
`totalRows` / `importedCount` / `failedCount` / `duplicateCount` Number
required ≥ 0, `skippedCount` Number default 0,
`status` enum `COMPLETED` / `PARTIAL` / `FAILED` required,
`errorSamples` array of `{rowNumber, reason}` (default `[]`, max 25 rows
saved by the import service). Index: `{importedAt:-1}`.

### export_batches — `backend/src/models/ExportBatch.ts`

`exportedAt` Date (default now), `fileName` String required,
`orderIds` array of ObjectId ref `Order` (each required),
`orderCount` Number required ≥ 0,
`processingStatus` enum `GENERATED` (default) / `CONFIRMED_PROCESSED`,
`confirmedAt` Date default null. Index: `{exportedAt:-1}`.

### mapping_presets — `backend/src/models/MappingPreset.ts`

`name` String required, trimmed, **unique**; `sheetName` String optional;
`mapping` Mixed, required (column-name mapping for imports).

## 4. API routes

Base URL in dev: `http://127.0.0.1:43110`. All routes below except health
require the Bearer token. All routes except health, system info/connect
require a connected database (503 otherwise). Bodies/queries are validated
with Zod; invalid input returns 400 `VALIDATION_ERROR` with the first
issue message.

### Health and system

| Method & path | What it does |
| --- | --- |
| `GET /api/health` | Public. `{status, service, version, environment, timestamp, database:{configured, connected, message}}` |
| `GET /api/v1/system/info` | App name/version, Node version, platform/arch, database status |
| `POST /api/v1/system/database/connect` | Body `{uri}`. Connects Mongoose to a new MongoDB URI at runtime (used by the Settings page). 502 on failure |

### Orders

| Method & path | What it does |
| --- | --- |
| `GET /api/v1/orders` | Paginated list. Query: `search, status, returnCondition, priority, province, district, city, product, dateFrom, dateTo, sortBy, page, limit` (limit ≤ 100, default 25). Returns items plus total, totalPages, per-status counts, and distinct product names |
| `POST /api/v1/orders` | Create a manual order. Always created as `PENDING` / `NONE`, `version: 1`, with a computed `dedupeKey`. No duplicate check on this route |
| `GET /api/v1/orders/:id` | One order by Mongo `_id` |
| `PATCH /api/v1/orders/:id` | Update order fields, optionally `expectedVersion` (409 `VERSION_CONFLICT` on mismatch). `status: DISPATCHED` runs the dispatch transaction (see BUSINESS_RULES). Any other status set clears `cancelledAt`; `CANCELLED` sets it to now |
| `POST /api/v1/orders/:id/return` | Body `{condition: RESELLABLE\|DAMAGED, returnCourierFeeCents (>=0 int), note?, expectedVersion?}`. Runs the return transaction. Only for dispatched, finance-recorded orders |

### Imports and exports

| Method & path | What it does |
| --- | --- |
| `POST /api/v1/imports/stage` | Body `{fileName, contentBase64}` (20 MB limit). Only `.numbers/.xlsx/.xls/.csv`. Writes the file to the OS temp folder `toms-staged-imports` and returns `{filePath}` |
| `POST /api/v1/imports/inspect` | Body `{filePath, sheetName?}`. Returns sheets, headers, row count, a suggested column mapping, and saved presets |
| `POST /api/v1/imports/preview` | Body `{filePath, sheetName?, mapping, defaultProduct?, defaultProvince?, defaultDistrict?, defaultCity?, defaultPriority?}`. Returns per-row `VALID` / `INVALID` / `DUPLICATE` preview. Creates nothing |
| `POST /api/v1/imports/commit` | Same body as preview. Re-runs the preview, creates an `ImportBatch`, inserts only VALID rows as `PENDING` orders. Returns 201 |
| `GET /api/v1/imports/history` | Last 100 import batches, newest first |
| `POST /api/v1/imports/presets` | Body `{name, sheetName?, mapping}`. Upserts a mapping preset by name |
| `GET /api/v1/exports/eligible` | `CONFIRMED` orders; by default only `exportedAt: null`. `?includePreviouslyExported=true` includes already-exported ones |
| `GET /api/v1/exports/history` | Last 100 export batches, newest first |
| `POST /api/v1/exports/generate` | Body `{orderIds?, includePreviouslyExported?, format: STANDARD_TOMS\|COURIER_UPLOAD, targetPath?}`. Only `CONFIRMED` orders can be exported. Creates a `GENERATED` batch and returns the file as base64, or writes it to `targetPath`. Does **not** mark orders exported |
| `POST /api/v1/exports/:batchId/confirm` | Marks the batch `CONFIRMED_PROCESSED` and sets `exportedAt` + `lastExportBatchId` on its still-`CONFIRMED` orders. Calling twice is a no-op |

### Dashboard and backup

| Method & path | What it does |
| --- | --- |
| `GET /api/v1/dashboard/stats` | Order counts per status, high-priority count, and imports/updates in the last 48 hours |
| `GET /api/v1/backup/export` | JSON download data: all orders, locations, import batches, export batches (`schemaVersion: 1`). Finance, product, supplier and purchase data are **not** included |

### Locations

| Method & path | What it does |
| --- | --- |
| `GET /api/v1/locations` | Seeds locations if the collection is empty, then returns all sorted by province/district/city |
| `POST /api/v1/locations` | Body `{province, district, city}` (each ≥ 2 chars). 409 `DUPLICATE_LOCATION` if district+city exists (case-insensitive) |
| `PATCH /api/v1/locations/:id` | Body `{isActive}` only — activate/deactivate a location |

### Products, suppliers, purchases

| Method & path | What it does |
| --- | --- |
| `GET /api/v1/products` | All products sorted by name |
| `GET /api/v1/products/unmatched-order-names` | Distinct order `product` strings with no case-insensitive match in `products`, each with an order count, sorted by count desc |
| `POST /api/v1/products` | Body `{name, costPriceCents?, sellingPriceCents?, stockQuantity?}` (all default 0). 409 `DUPLICATE_PRODUCT` |
| `PATCH /api/v1/products/:id` | Update any of `name, costPriceCents, sellingPriceCents, stockQuantity`. The API accepts cost/stock even though the UI hides/locks them |
| `GET /api/v1/suppliers` | All suppliers sorted active-first then name. `?activeOnly=true` filters to active |
| `POST /api/v1/suppliers` | Body `{name, phone?, notes?}`. Created active. 409 `DUPLICATE_SUPPLIER` |
| `PATCH /api/v1/suppliers/:id` | Update `name, phone, notes, isActive` (isActive=false archives) |
| `GET /api/v1/purchases` | Paginated purchases. Query: `search, supplierId, productId, dateFrom, dateTo, sortBy (NEWEST\|OLDEST\|HIGHEST_TOTAL), page, limit` |
| `POST /api/v1/purchases` | Creates a stock purchase **and** updates the product (stock + cost) in one MongoDB transaction. Body `{productId, supplierId, quantity, unitPriceCents, transportCostCents?, purchaseDate?, paymentStatus?, notes?}`. Rejects archived suppliers (400 `ARCHIVED_SUPPLIER`). Creates **no** finance entry |
| `PATCH /api/v1/purchases/:id` | Only `paymentStatus` and/or `notes` (strict schema). Quantity/price/product cannot be edited; there is no delete route |

### Finance

| Method & path | What it does |
| --- | --- |
| `GET /api/v1/finance/categories` | Seeds default categories if missing, then lists them. Query: `type`, `activeOnly=true` |
| `POST /api/v1/finance/categories` | Body `{type, name}`. Created non-system and active. 409 `DUPLICATE_CATEGORY` |
| `PATCH /api/v1/finance/categories/:id` | Rename and/or archive (`isActive`). System categories cannot be renamed or archived (403 `SYSTEM_CATEGORY_LOCKED`) |
| `GET /api/v1/finance/entries` | Paginated entries. `type` is **required**. Query: `search` (category/note), `category`, `source`, `dateFrom`, `dateTo`, `sortBy (NEWEST\|OLDEST\|HIGHEST_AMOUNT), page, limit`. Also returns `filteredTotalCents`: signed sum where `isReversal` amounts count negative |
| `POST /api/v1/finance/entries` | Body `{type, date, amountCents, category, note?}`. Category must exist and be active for that type (case-insensitive; stored with the category's canonical spelling). Created with `source: MANUAL` |
| `PATCH /api/v1/finance/entries/:id` | Edit `date, amountCents, category, note` for `MANUAL` entries. For `AD_AUTO` entries only `amountCents`/`note` (sending `date` or `category` → 400). `ORDER_DISPATCH`/`ORDER_RETURN` → 403 `ENTRY_LOCKED`. `type`, `source`, `isReversal`, `orderId` cannot be changed |
| `DELETE /api/v1/finance/entries/:id` | Deletes `MANUAL` or `AD_AUTO` entries. `ORDER_DISPATCH`/`ORDER_RETURN` → 403 `ENTRY_LOCKED` |
| `GET /api/v1/finance/ads/rule` | Returns the single daily ad rule, creating a default (0, inactive, start = today Colombo) if missing |
| `PUT /api/v1/finance/ads/rule` | Body `{dailyAmountCents, startDate, isActive, note?}`. Upserts the rule, applies the resume/backfill rules in BUSINESS_RULES, then runs ad catch-up if active and amount > 0. Response adds `createdCount` |
| `GET /api/v1/finance/ads/campaigns` | All campaign budgets, newest first |
| `POST /api/v1/finance/ads/campaigns` | Body `{campaignName, totalBudgetCents, days, startDate, isActive?=true, note?}`. Creates the campaign, then runs catch-up if active. Response adds `createdCount` |
| `PUT /api/v1/finance/ads/campaigns/:id` | Full update of a campaign (same fields). Applies the same resume rules, then catch-up if active. Response adds `createdCount` |
| `GET /api/v1/finance/reports/summary` | Read-only report. Query: `dateFrom`, `dateTo` (required, valid calendar dates, from ≤ to), `groupBy=day\|week\|month` (default `day`). Returns totals, per-category totals, order/return counts, return loss, ads/packaging/product-cost highlights, stock-purchase info totals, current stock value, and a zero-filled time series |
| `GET /api/v1/finance/settings` | The single settings row, creating `{packagingCostCents: 0, shippingFeeCents: 0}` if missing |
| `PUT /api/v1/finance/settings` | Body `{packagingCostCents, shippingFeeCents}` (both required, integer ≥ 0). Upserts the single row |

## 5. Money rules

- All finance/product money fields ending in `Cents` are **integer LKR
  cents** (100 cents = Rs. 1.00). Mongoose and Zod validators reject
  non-integers and negatives (entries must be > 0).
- The exception is `Order.orderAmount`, a plain Number in **LKR rupees**
  (can be a float like `1250.5`). It is converted to cents only at
  dispatch: `Math.round(orderAmount × 100)`.
- The frontend accepts decimal LKR input and converts with
  `Math.round(value × 100)`; it displays amounts with
  `formatCurrencyLKR` (`Rs. #,##0.00`, `en-LK` locale).
- New product cost after a purchase:
  `Math.round(unitPriceCents + transportCostCents / quantity)` (integer
  cents, latest purchase wins — no averaging).
- Reversal entries keep `amountCents > 0` and set `isReversal: true`.
  Everywhere totals are computed (entry list `filteredTotalCents`,
  reports), a reversal counts as **negative** for its own type:
  an income reversal subtracts from income; an expense reversal
  subtracts from expenses.
- Stock purchases create no finance entries. In reports they are shown
  separately as information only and never reduce profit.

## 6. Date and time rules

- Timezone for finance dates is **Asia/Colombo** (UTC+5:30, no DST).
- `FinanceEntry.date`, ad rule/campaign dates are strings `"YYYY-MM-DD"`
  in Colombo time — never Date objects — so they cannot shift by timezone.
  "Today" is computed with
  `Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Colombo'})`.
- Dispatch and return entries are dated with the Colombo date at the
  moment the action happens. `Order.dispatchedAt` / `returnedAt` are real
  Date timestamps (stored in UTC, returned as ISO strings).
- `StockPurchase.purchaseDate` is a Date. A `"YYYY-MM-DD"` input is
  stored as midnight `+05:30`; if the date is omitted, today's Colombo
  date is used the same way.
- Report date ranges match `FinanceEntry.date` strings directly. Order
  dispatch/return counts and purchase totals are bucketed by converting
  the stored timestamp to a Colombo date string in MongoDB
  (`$dateToString` with `timezone: 'Asia/Colombo'`).
- Report weeks start on **Monday**. Time-series buckets (day/week/month)
  are zero-filled on the server for the whole requested range.
- Order list `dateFrom`/`dateTo` filters compare against `importedDate`;
  `dateTo` is extended to 23:59:59.999 in **server-local** time by the
  route code (not explicitly Colombo).
- Category/seeding notes: locations seed from `shared` seed data when the
  collection is empty; finance categories seed lazily on several routes.

## Questions / Possible issues

1. **Unused SQLite/Drizzle code.** `backend/src/db/schema.ts` (and
   `backend/drizzle.config.ts` plus the `better-sqlite3` / `drizzle-orm`
   dependencies) define a full SQLite copy of every collection, but
   nothing in `backend/src` imports it; the app runs on Mongoose/MongoDB.
   The SQLite schema also differs slightly (e.g. extra indexes on
   `dispatchedAt`/`returnedAt`). Is this dead code to delete, or a planned
   migration?
2. **README vs dependencies.** `FINANCE_PROGRESS.md` describes the backend
   as "Express 4, Mongoose 8" only, but `backend/package.json` also has
   the Drizzle/SQLite packages above. Also, `frontend/package.json` does
   not list `vite` itself as a dependency (only `@vitejs/plugin-react`),
   although the lockfile resolves Vite 7.3.8. Should Vite be a direct
   devDependency?
3. **Credentials in `.env.example`.** The example file contains a
   commented-out MongoDB Atlas URI with a username and password in it.
   Should be removed and the password rotated if it was ever a real one.
4. **`Order.orderAmount` is a float in rupees**, contradicting the
   "integer cents, never float" rule used everywhere else. Values like
   `0.1 + 0.2` errors can only be rounded away at dispatch time.
5. **No database-level uniqueness for orders.** `orderId` and `dedupeKey`
   indexes are not unique, and the manual-create route
   (`POST /api/v1/orders`) performs no duplicate check at all. Duplicate
   prevention for imports is application-level only (see BUSINESS_RULES).
6. **Backup is incomplete.** `GET /api/v1/backup/export` includes only
   orders, locations, import batches and export batches — not products,
   suppliers, purchases, finance entries/categories/settings, ad rules or
   campaigns. A restore from this backup would lose all finance data.
7. **Products link to orders by name string.** Renaming a product via the
   API does not update `Order.product` on existing orders, so those
   orders stop matching at dispatch (they appear in
   `unmatched-order-names`). Intentional?
8. **Transactions require a replica set.** Purchases, dispatch and return
   use `session.withTransaction()`, which fails on a standalone MongoDB.
   Atlas provides a replica set, but local non-Atlas MongoDB will not work
   for those routes. Is that acceptable?
9. **`Other Income` is seeded with `isSystem: false`**
   (`categorySeeder.ts`), unlike every other default category, so it can
   be renamed/archived through the API like a custom category. Intentional?
10. **`GET /api/v1/finance/entries` requires `type`** (no default), unlike
    most list endpoints. The frontend always sends it, but API consumers
    get a 400 without it.
