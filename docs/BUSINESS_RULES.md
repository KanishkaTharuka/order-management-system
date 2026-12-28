# PrivateProfit — Business Rules

This document describes what the code actually does, step by step. All
amounts are integer LKR cents in finance/product records (100 cents =
Rs. 1.00), except `Order.orderAmount`, which is rupees (see
ARCHITECTURE.md). Finance entry dates are Asia/Colombo `"YYYY-MM-DD"`
strings.

## 1. Order import

Import happens in three API calls: `stage` → `inspect` → `preview` →
`commit` (see ARCHITECTURE.md). Preview creates nothing. Commit re-runs
the preview logic and inserts only the VALID rows.

For each spreadsheet row, in this order:

1. Completely blank rows are skipped and counted as `emptyRowsSkipped`.
2. Values are read through the user-chosen column mapping. Missing
   province/district/city fall back to the mapping defaults given in the
   request, then (if the address mentions a known active city of length
   ≥ 4) are inferred from the address, then default to the literal string
   `Unassigned`. Missing product falls back to `defaultProduct`, then to
   the literal `TikTok Lead Order`.
3. Validation errors (row becomes `INVALID`):
   - `orderId` missing
   - `customerName` missing or shorter than 2 characters
   - `phoneNumber` missing or not matching `^[0-9+\-\s]{7,20}$`
   - `address` missing or shorter than 3 characters
   - `quantity`: blank means 1; otherwise must be an integer ≥ 1
   - `orderAmount`: blank means 0; commas/spaces are stripped, then it
     must parse to a number ≥ 0 (stored as rupees, can be a float)
4. Duplicate check (row becomes `DUPLICATE`). A row is a duplicate when its
   lower-cased `orderId` **or** its `dedupeKey` already exists in the
   database, or was already seen earlier in the same file.
   `dedupeKey` is the first 32 hex chars of SHA-256 over
   `orderId(lower, trimmed) + "|" + phone(digits and "+" only) + "|" + product(lower, trimmed)`.
   Only rows without errors are added to the "seen in file" sets.
5. Valid rows are inserted with: `status: PENDING`, `callOutcome: NONE`,
   `priority` = request `defaultPriority` or `MEDIUM`, `version: 1`,
   one shared `importedDate` timestamp for the whole batch, and
   `importBatchId` pointing to a new ImportBatch record. The batch status
   is `COMPLETED` (no invalid/duplicate rows), `PARTIAL` (some skipped),
   or `FAILED` (zero valid rows). Up to 25 invalid rows are saved as error
   samples on the batch.

Important consequences:

- **No finance entries, no stock change, no product check.** Imported
  orders are always `PENDING`, even if the spreadsheet has a status
  column — there is no status mapping in the import tool.
- `financeRecorded` stays `false` (model default) for imported orders.
- There is no database unique constraint behind the duplicate check;
  `orderId` and `dedupeKey` indexes are not unique, and the commit step
  simply re-runs the same preview.

Manual order creation (`POST /api/v1/orders`) is different: it forces
`PENDING`/`NONE`, computes a `dedupeKey`, but performs **no duplicate
check at all**. Its phone normalization for the key also differs from
import (it removes whitespace only, keeping dashes; import removes every
character except digits and `+`).

## 2. Normal status changes

Status changes go through `PATCH /api/v1/orders/:id`. The backend does
not restrict which status can follow which (e.g. `PENDING → CONFIRMED`,
`CONFIRMED → PENDING`, `CANCELLED → CONFIRMED` are all accepted by the
API), except for the dispatch, return and lock rules below.

- Any editable fields may be sent together: customer details, address,
  location, `product`, `quantity`, `orderAmount`, `priority`,
  `callOutcome`, `notes`, `cancellationReason`, `status`.
- Setting `status: CANCELLED` sets `cancelledAt` to now. Setting any
  other status sets `cancelledAt` to null.
- `callOutcome` is independent of `status` on the backend — recording
  `NO_ANSWER` etc. does not change the status by itself.
- Every successful update increments `version` by 1. If the request
  includes `expectedVersion`, it must equal the current version or the
  update fails with 409 `VERSION_CONFLICT`. If omitted, there is no
  version check (last write wins), except that RETURNED orders can never
  match the update filter (see section 9).
- Non-dispatch status changes create **no** finance entries and change
  **no** stock.

## 3. DISPATCH

Dispatch is only triggered by `PATCH /api/v1/orders/:id` with
`status: DISPATCHED`. It runs in a single SQLite transaction
(`dispatchOrderWithFinance`): either everything happens or nothing does.

Steps inside the transaction:

1. Load the order. Check `expectedVersion` if given (409 on mismatch).
2. If `financeRecorded` is already `true`, run the lock check and return
   the order unchanged (idempotent no-op — see sections 8 and 9).
3. Work out the effective values: `product`, `quantity` and
   `orderAmount` come from the PATCH body if present, otherwise from the
   stored order.
4. Find the Product whose `name` equals the effective product name
   (trimmed, case-insensitive collation). Not found →
   400 `PRODUCT_NOT_FOUND`, nothing changes.
5. Check `product.stockQuantity >= effectiveQty`. Otherwise →
   400 `INSUFFICIENT_STOCK`, nothing changes.
6. Resolve the selling amount (see section 7). If it is ≤ 0 →
   400 `NO_SELLING_PRICE`, nothing changes.
7. Read the single FinanceSettings row (`packagingCostCents`,
   `shippingFeeCents`; missing row means 0/0).
8. Decrease stock: `stockQuantity -= effectiveQty`.
9. Create finance entries (all dated today in Asia/Colombo, note
   `Order #<orderId>`, `source: ORDER_DISPATCH`, `isReversal: false`,
   `orderId` = the order). Entries with amount 0 are skipped:

   | Type | Category | Amount (cents) |
   | --- | --- | --- |
   | INCOME | `Order Sales` | selling amount + shipping fee |
   | EXPENSE | `Product Cost` | `product.costPriceCents × qty` (cost at this moment) |
   | EXPENSE | `Packaging` | settings packaging cost |
   | EXPENSE | `Courier` | settings shipping fee |

   Note: the shipping fee charged to the customer is **not** a separate
   income entry — it is added into the single `Order Sales` income entry.
10. Update the order in the same transaction: apply the PATCH fields,
    `status: DISPATCHED`, `orderAmount` rewritten to the resolved selling
    amount in rupees with 2 decimals, `cancelledAt: null`,
    `financeRecorded: true`, `dispatchedAt: now`, `version += 1`.

The settings values and the product cost are **snapshotted into the
entries at dispatch time**. Changing settings, product cost or selling
price later never changes past entries.

Dispatch does not check the previous status: any order that is not
already finance-recorded (e.g. `PENDING`, `CONFIRMED`, even `CANCELLED`)
can be dispatched this way. There is no bulk-dispatch endpoint.

## 4. RETURN

Return is a separate endpoint, `POST /api/v1/orders/:id/return`, with
body `{condition, returnCourierFeeCents, note?, expectedVersion?}`. It
also runs in one transaction (`returnOrderWithFinance`); default finance
categories are seeded first (outside the transaction).

Guards, in order:

- Order not found → 404. `expectedVersion` mismatch → 409.
- Already `RETURNED` → 400 `ALREADY_RETURNED`.
- Not (`status = DISPATCHED` **and** `financeRecorded = true`) →
  400 `RETURN_NOT_ALLOWED`.

The service then loads the original dispatch entries
(`source: ORDER_DISPATCH` for this order) and creates return entries
dated today (Asia/Colombo), `source: ORDER_RETURN`,
`orderId` = the order, `note` = `Order #<orderId> (<CONDITION>)` plus
` - <note>` if a note was given:

| # | Type | Category | Amount | isReversal | When |
| --- | --- | --- | --- | --- | --- |
| 1 | INCOME | `Order Sales` (original category) | original dispatch income amount (selling + shipping) | `true` | Always, if the original income entry exists and is > 0 |
| 2 | EXPENSE | `Product Cost` (original category) | original dispatch product-cost amount | `true` | Only for `RESELLABLE`, and only if the original entry exists and is > 0 |
| 3 | EXPENSE | `Return Courier` | `returnCourierFeeCents` from the request | `false` | Only if the fee is > 0 |

Side effects and non-effects:

- `RESELLABLE`: the product is looked up by the order's stored product
  name (trimmed, case-insensitive). Not found → 400
  `PRODUCT_NOT_FOUND` and the whole return rolls back. Found → stock
  increases by the order's quantity. Entry 2 reverses the product cost.
- `DAMAGED`: stock stays reduced, no product lookup happens, and there
  is no product-cost reversal entry — the original `Product Cost`
  expense simply remains. (There is no 0-amount "loss" entry.)
- **Packaging is never reversed. The outbound `Courier` expense is
  never reversed.** Only the combined income (which contains the
  shipping fee) is reversed via entry 1.
  **Owner decision:** On RETURN, the outbound `Courier` and `Packaging` expenses are intentionally NOT reversed because these costs are not recoverable. This is correct behavior, not a bug, and must be preserved in the migration.
- Order update (same transaction, filtered on
  `status: DISPATCHED` + `financeRecorded: true`):
  `status: RETURNED`, `returnedAt: now`, `returnCondition`,
  `returnCourierFeeCents` (stored even when 0), `returnNote`,
  `version += 1`. `financeRecorded` stays `true` and `dispatchedAt` is
  kept.

## 5. Stock purchases and product cost

`POST /api/v1/purchases` runs in one transaction:

1. Load product (404 `PRODUCT_NOT_FOUND` if missing) and supplier
   (404 `SUPPLIER_NOT_FOUND`; archived supplier → 400
   `ARCHIVED_SUPPLIER`).
2. `totalCostCents = quantity × unitPriceCents + transportCostCents`
   (computed by the server; any client-sent total is ignored).
3. Create the purchase with snapshot `productName`/`supplierName`.
   `purchaseDate` defaults to today (Colombo); `paymentStatus` defaults
   to `PAID`; `transportCostCents` defaults to 0.
4. Update the product: `stockQuantity += quantity` and
   `costPriceCents = Math.round(unitPriceCents + transportCostCents / quantity)`.

So the product cost is always the **latest purchase's** per-unit cost
including a share of that purchase's transport — there is no weighted
average with existing stock, and buying more stock at a new price
immediately reprices **all** remaining stock to the new cost. Past
dispatch entries keep the cost that was current when they happened.

`PATCH /api/v1/purchases/:id` accepts only `paymentStatus` and `notes`.
Quantity, prices, product and supplier cannot be edited, and there is no
delete route — a wrong purchase cannot be undone through the API (the
product's stock/cost figures themselves can still be edited directly
through the product API; the UI locks those fields, the API does not).

A stock purchase creates **no finance entry**. `paymentStatus`
(PAID/UNPAID) has no effect on stock, cost or profit; in the report it
only splits the informational "stock purchases" totals into total and
unpaid.

Example: buy 10 units at Rs. 500.00 (50000 cents) with Rs. 50.00 transport
(5000 cents). Total = 505000 cents (Rs. 5,050.00). New product cost =
`Math.round(50000 + 5000/10)` = 50500 cents (Rs. 505.00/unit). A later
purchase of 4 units at Rs. 600.00 with Rs. 10.01 transport gives
`Math.round(60000 + 1001/4)` = `Math.round(60250.25)` = 60250 cents,
replacing the old cost completely.

## 6. Advertising: daily rule and campaign budgets

There are two independent automatic ad-spend sources. Both create
EXPENSE entries with category `Ads`, `source: AD_AUTO`, dated per day.

### When generation runs

Catch-up runs: (a) once when the backend starts (skipped in `test`
environment), (b) every 30 minutes via `setInterval`, and (c) immediately
after saving the daily rule or a campaign while it is active. A single
in-process promise prevents two catch-ups running at the same time in
the same process. If the database is not connected, catch-up does
nothing and returns 0.

### Daily rule (single rule, `campaignId: null`)

If the rule is active and `dailyAmountCents > 0`, catch-up generates one
entry per missing day from the day after `lastGeneratedDate` (or
`startDate` if never generated) up to and including today — i.e. missed
days are backfilled. Each entry: amount = `dailyAmountCents` (the value
at generation time), note = the rule's note, `campaignId: null`,
`campaignName: ''`. Afterwards `lastGeneratedDate` is set to today.

### Campaign budgets (`campaignId` = campaign id)

For each active campaign, the budget is split across its days:

- `base = floor(totalBudgetCents / days)`
- `remainder = totalBudgetCents mod days`
- Every day gets `base` cents, except the **last day**, which gets
  `base + remainder`. So the daily amounts always add up to the total.

Example: Rs. 1,000.00 over 3 days = 100000 cents → 33333, 33333, 33334.

Catch-up generates from the day after `lastGeneratedDate` (or
`startDate`) up to `min(today, endDate)` where
`endDate = startDate + days − 1`. Entry note is
`<campaignName>` or `<campaignName> - <note>`; `campaignName` is also
stored in its own field. When the last day has been generated, the
campaign is automatically set `isActive: false`. Amounts ≤ 0 are skipped
(the API requires total ≥ days, so base is at least 1).

### Pause / resume / edit behaviour (daily rule and campaigns alike)

- Paused (inactive) rules/campaigns are skipped by catch-up, so no
  entries are created for paused days and `lastGeneratedDate` does not
  move during the pause.
- Resuming with an unchanged `startDate` (and a non-null
  `lastGeneratedDate`) sets `lastGeneratedDate` to yesterday (Colombo),
  so paused days are **not** backfilled; generation continues from today.
- Saving with a `startDate` earlier than the last generated date (or,
  when never generated, a changed `startDate`) resets
  `lastGeneratedDate` to null, so generation is re-attempted from the
  start date. Already-existing entries for a date are not duplicated
  (unique index, section 8) and are not updated to the new amounts.
- Changing the daily amount / budget / days does not change entries
  already generated; only future generated days use the new values.
- Deleting an `AD_AUTO` entry (allowed; see section 10) does not move
  `lastGeneratedDate` back, so that day is not regenerated.

## 7. Selling price fallback

At dispatch, the selling amount is resolved as:

1. `Math.round(effectiveOrderAmount × 100)` cents, if that is > 0.
   (`effectiveOrderAmount` is the PATCH value if sent, else the stored
   order amount.)
2. Otherwise `product.sellingPriceCents × quantity`.
3. If the result is still ≤ 0, dispatch fails with 400
   `NO_SELLING_PRICE` and nothing changes.

The resolved amount is written back to `Order.orderAmount` in rupees
with 2 decimals (`cents / 100`), even when it came from the order amount
itself (so `1250.5` stays `1250.5`, and `1250.555` becomes `1250.56` via
the cents rounding). The product's selling price is never consulted when
the order has a positive amount. Changing a product's selling price
later affects only future fallback dispatches.

## 8. Idempotency: what prevents duplicates

| Action | Mechanism |
| --- | --- |
| Dispatch (stock + entries created once) | `financeRecorded` flag checked and set inside the transaction. A repeat `PATCH` with `status: DISPATCHED` and no locked-field changes returns the existing order unchanged (HTTP 200, no new entries, no stock change, no version bump). Backstop: partial unique index `{source, orderId, category}` for `ORDER_DISPATCH` entries |
| Return | Order must be `DISPATCHED` + `financeRecorded`; the update filter requires both, and an already-RETURNED order fails with `ALREADY_RETURNED` before any entry is created. Backstop: partial unique index `{source, orderId, category, isReversal}` for `ORDER_RETURN` entries |
| Daily ad rule | `lastGeneratedDate` cursor (generation always starts the day after it) + in-process single-flight promise + partial unique index `{source, date, campaignId}` for `AD_AUTO` (campaignId null for the daily rule). Duplicate-key errors (code 11000) during catch-up are silently ignored |
| Campaign budgets | Same unique index per `{date, campaignId}`; per-campaign `lastGeneratedDate` cursor; auto-deactivation after the last day |
| Order import | Preview checks existing `orderId` (lower-cased) and `dedupeKey` in the database and within the file; commit re-runs the preview. **No database unique constraint** — see issues |
| Stock purchases | **Nothing.** No idempotency key and no unique index: submitting the same purchase twice creates two purchases and adds stock twice |
| Manual finance entries | Nothing (no idempotency key) |
| Export confirm | Calling confirm on an already-confirmed batch returns it unchanged |
| Names that must be unique | Products, suppliers, categories (per type), locations (district+city), mapping presets (upsert by name): enforced by a mix of unique indexes and case-insensitive pre-checks returning 409 |
| Concurrent edits | Optional `expectedVersion` optimistic locking (409 on mismatch). This prevents lost updates but is not idempotency |

## 9. Locked states

There is no order-delete endpoint at all. Locks apply to PATCH edits:

| Order state | What is locked | What still works |
| --- | --- | --- |
| Not dispatched (`financeRecorded: false`) | Nothing finance-related | Everything editable, including `product`, `quantity`, `orderAmount`, `status`. `status: DISPATCHED` triggers the dispatch transaction instead of a plain update |
| Dispatched (`financeRecorded: true`, status `DISPATCHED`) | `status` cannot be changed to anything other than `DISPATCHED`; `quantity`, `orderAmount` and `product` cannot be changed (400 `ORDER_LOCKED` if present in a PATCH) | Other fields (`customerName`, phones, `address`, location, `priority`, `callOutcome`, `notes`, `cancellationReason`) can still be edited via a normal PATCH (i.e. without `status`). Editing quantity/amount/product via the API is therefore impossible after dispatch |
| Returned (`status: RETURNED`) | **Everything.** All PATCH edits are blocked permanently: the update filter excludes RETURNED orders, and locked-field edits fail earlier with `ORDER_LOCKED`. A second return attempt fails with `ALREADY_RETURNED` | Nothing — the order is effectively read-only (it can still be listed/filtered/exported as data) |

Caveats found in the code (see issues): a repeat dispatch PATCH that
includes `status: DISPATCHED` goes through the dispatch path and silently
ignores any other fields sent with it; and the API allows setting a
non-dispatched order directly to `RETURNED` through a normal PATCH.

Related locks outside orders:

- `ORDER_DISPATCH` and `ORDER_RETURN` finance entries cannot be edited
  or deleted (403 `ENTRY_LOCKED`).
- `AD_AUTO` entries can have only `amountCents` and `note` edited;
  `date`/`category` edits are rejected. They can be deleted.
- `MANUAL` entries can be fully edited (date, amount, category, note)
  and deleted. `type`, `source`, `orderId`, `campaignId` and
  `isReversal` can never be changed through the API.
- System finance categories cannot be renamed or archived (403).
- Stock purchases cannot have quantity/price/product edited or be
  deleted (only `paymentStatus`/`notes`).

## 10. Manual entries and categories (for completeness)

- `POST /finance/entries` creates a `MANUAL` entry. The category must
  exist, be active, and match the entry type (case-insensitive lookup;
  the stored category is the category record's canonical name).
- Default categories are seeded lazily (on category list/create, entry
  create, and at the start of a return): EXPENSE `Ads`, `Product Cost`,
  `Packaging`, `Courier`, `Return Courier`, `Other` (system); INCOME
  `Order Sales` (system), `Other Income` (not system).

## 11. How profit is calculated

Profit is never stored. It is always computed from finance entries:

```text
signed amount of an entry = isReversal ? −amountCents : amountCents
profit(from..to) = Σ signed amounts of INCOME entries in range
                 − Σ signed amounts of EXPENSE entries in range
```

The report endpoint (`GET /api/v1/finance/reports/summary`) sums entries
whose `date` string is in range. The entry list endpoint returns
`filteredTotalCents` using the same signed rule for the requested type
only. The dashboard's "Today's Profit" / "This Month's Profit" cards use
the same report totals (today = today's bucket of the month report).

Stock purchases are excluded from profit (shown as separate info totals).
Current stock value = `Σ stockQuantity × costPriceCents` over all
products, at today's cost prices.

For a single dispatched order the lifetime effect simplifies to:

```text
income   = selling amount + shipping fee
expenses = product cost + packaging + shipping fee
profit   = selling amount − product cost − packaging     (shipping cancels)
```

### Example 1 — dispatch

Settings: packaging Rs. 50.00 (5000¢), shipping Rs. 300.00 (30000¢).
Product cost Rs. 800.00/unit (80000¢). Order: qty 2, amount Rs. 2,000.00.

Entries created: INCOME Order Sales 230000¢; EXPENSE Product Cost
160000¢; EXPENSE Packaging 5000¢; EXPENSE Courier 30000¢. Stock −2.

```text
profit = 230000 − (160000 + 5000 + 30000) = 35000¢  (Rs. 350.00)
       = 200000 (sales) − 160000 (product) − 5000 (packaging)
```

### Example 2 — resellable return of the same order

Return fee Rs. 250.00 (25000¢), condition `RESELLABLE`, on a later date.

Return entries: INCOME Order Sales reversal 230000¢ (`isReversal`);
EXPENSE Product Cost reversal 160000¢ (`isReversal`); EXPENSE Return
Courier 25000¢. Stock +2. Packaging and outbound Courier are **not**
reversed.

```text
lifetime income   = 230000 − 230000 = 0
lifetime expenses = 160000 + 5000 + 30000 − 160000 + 25000 = 60000¢
lifetime profit   = −60000¢  (Rs. −600.00)
                  = −(packaging 5000 + outbound courier 30000 + return courier 25000)
```

### Example 3 — damaged return of the same order

Return fee Rs. 250.00, condition `DAMAGED`.

Return entries: INCOME Order Sales reversal 230000¢ (`isReversal`);
EXPENSE Return Courier 25000¢. No product-cost reversal; stock stays −2.

```text
lifetime income   = 230000 − 230000 = 0
lifetime expenses = 160000 + 5000 + 30000 + 25000 = 220000¢
lifetime profit   = −220000¢  (Rs. −2,200.00)
```

In the report for the return period, `returnLoss` for this order is
`damagedProductCostCents` 160000¢ + `returnCourierCents` 25000¢ =
185000¢ (Rs. 1,850.00). Note this is an informational subtotal: it does
not include the packaging or outbound courier amounts that also remain
as expenses. (See issues for how `returnCourierCents` is computed.)

## Questions / Possible issues

1. **Return reversals contradict `FINANCE_PROGRESS.md`.** The progress
   file (Step 5) says a return "reverses `Courier` expense" (and by
   implication the outbound courier cost is cancelled), but
   `orderReturnFinanceService.ts` never reverses the outbound `Courier`
   expense or the `Packaging` expense. Lifetime loss on a resellable
   return therefore includes the outbound courier fee (Example 2). Which
   behaviour is intended?
2. **Dispatch income is one combined entry.** The shipping fee is added
   into the single `Order Sales` income entry instead of being a separate
   `Courier` income entry, so income-by-category never shows courier
   income. `FINANCE_PROGRESS.md` wording ("Income = Order Sales +
   Courier") is ambiguous about this. Intended?
3. **RETURNED can be set through a plain PATCH.** `PATCH /orders/:id`
   with `status: RETURNED` on an order that was never dispatched is
   accepted by the normal update path (no return entries, no
   `returnCondition`/`returnedAt`), and the order is then permanently
   locked. The return endpoint is not enforced for undispatched orders.
4. **Dispatch does not require `CONFIRMED`.** Any non-finance-recorded
   order — including `PENDING` or `CANCELLED` — can be dispatched. Is
   that intended?
5. **Repeat-dispatch PATCH silently drops other fields.** Sending
   `status: DISPATCHED` together with e.g. a corrected `notes` or phone
   number on an already-dispatched order returns 200 but applies none of
   those changes, because the dispatch path returns the stored order.
   Sending the same edits without `status` works. Inconsistent.
6. **Duplicate-order protection is application-level only**, and manual
   order creation has none. Two near-simultaneous imports (or a manual
   create racing an import) can both pass the preview check and insert
   rows with the same `orderId`/`dedupeKey`, since neither field has a
   unique index. The manual-create `dedupeKey` also normalizes phones
   differently from import, so the same real-world duplicate can produce
   different keys.
7. **Stock purchases are not idempotent and cannot be corrected.** A
   double-submitted purchase adds stock and replaces cost twice; there
   is no delete and no edit of quantity/price. (The product API can be
   used to hand-fix stock/cost afterwards, with no audit trail.)
8. **The product cost/stock "guard" is UI-only.** The frontend hides
   cost/stock on create and locks them on edit, but
   `PATCH /api/v1/products/:id` still accepts `costPriceCents` and
   `stockQuantity` from any API client, bypassing the purchase flow.
9. **Editing ad rules/campaigns after generation leaves old entries at
   old amounts.** Existing `AD_AUTO` entries are never regenerated or
   adjusted, duplicate protection blocks re-creation at the new amount,
   and the total actually generated for a campaign can therefore differ
   from its `totalBudgetCents`. Resuming a paused campaign also skips
   the paused days by design, so its generated total can be less than
   the budget — is that the intended meaning of the budget?
10. **Report `returnLoss` mixes two bases.** `damagedProductCostCents`
    is computed from orders by `returnedAt` in range, while
    `returnCourierCents` is the in-range `Return Courier` expense total
    for **all** returns (including resellable ones) by entry date. In a
    period with mixed returns the `totalCents` can combine unrelated
    amounts, and it excludes packaging/outbound-courier losses.
11. **Negative category totals in reports.** Because reversals are
    signed, a return in a later period than its dispatch shows negative
    income/expense category amounts (e.g. negative `Product Cost`) in
    that period's report. Combined-period profit is correct, but
    per-category/per-period figures can look odd.
12. **Report order counts overlap.** `dispatchedOrders` counts every
    order whose `dispatchedAt` falls in range, including orders later
    returned (`dispatchedAt` is kept after return), so dispatched +
    returned counts are not a partition of orders.
13. **Damaged returns with zero original product cost record no loss.**
    If the product cost was 0 at dispatch, no `Product Cost` entry was
    created, so a damaged return contributes 0 to
    `damagedProductCostCents` even though a physical item was lost.
14. **Resellable return depends on the product still existing under the
    order's product name.** If the product was renamed (possible via the
    product API), a resellable return fails entirely while a damaged
    return succeeds. Asymmetry intended?
15. **Ad generation only happens while the backend process runs**
    (startup, every 30 minutes, or on rule/campaign save). Days with the
    app closed are backfilled on the next start, so entries can appear
    late, dated in the past.
