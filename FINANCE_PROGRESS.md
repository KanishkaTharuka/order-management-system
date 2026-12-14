# TOMS Finance – Progress

## Project summary
- Existing app: order management only (statuses: pending, contacting customer, confirmed, canceled; DISPATCHED will be added in Step 4).
- Finance is being built SIMPLY, step by step. No ledger, no weighted average, no snapshot, no equity, no period lock, no settlement batches.
- Currency LKR. Timezone Asia/Colombo. Money stored as integer cents, never float.

## Fixed business rules
- Product cost price is set in one place on the product.
- Packaging cost: one default value in Finance Settings, same for every order.
- Courier cost = customer shipping fee: one default value in Finance Settings, same for every order.
- When an order becomes DISPATCHED (once only): reduce stock, add income, add expenses automatically.
  - Income = item selling amounts + shipping fee
  - Expenses = product cost x qty + packaging + courier cost
  - Profit = item selling amounts - product cost - packaging
- financeRecorded flag on the order prevents duplicate entries.
- Existing orders are not backfilled.
- Order management code is changed as little as possible; finance logic lives in separate finance files.

## Steps
1. Product cost and stock - DONE
2. Suppliers + Stock Purchases - TODO
3. Income and Expenses (categories, ads spend) - TODO
4. DISPATCHED status + auto stock/income/expense - TODO
5. Reports (daily/weekly/monthly) + return handling - TODO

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

## API routes
- Step 1:
  - `GET /api/v1/products` — list all products sorted by name
  - `POST /api/v1/products` — create a product (`name`, `costPriceCents` int >= 0, `stockQuantity` int >= 0)
  - `PATCH /api/v1/products/:id` — update product (`name`, `costPriceCents`, `stockQuantity`)

## Decisions and open issues
- Step 1:
  - No standalone `Product` model existed previously (`Order.product` is a plain `string`), so a dedicated `products` collection and `Products` page were added without altering `Order` behavior or Excel import/export flows.
  - `costPriceCents` is stored strictly as a non-negative integer (LKR cents); the UI accepts LKR decimal input (up to 2 decimal places) and converts to integer cents via `Math.round(Number(val) * 100)`.
  - In `useTomsStore`, the catalog list is named `catalogProducts` to avoid colliding with the existing `products: string[]` order-filter list.
