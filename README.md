# PrivateProfit (by KaniBiz)

A secure, offline-first cross-platform desktop application (**Windows `.exe`** and **macOS `.dmg`**) for importing order/lead files (`.numbers`, `.xlsx`, `.xls`, `.csv`), managing manual customer confirmation calls, organizing Sri Lankan deliveries by **Province → District → City**, exporting confirmed orders to Excel, and tracking stock, expenses, ad spend, and profit in a local SQLite database (`privateprofit.db`).

---

## Architecture

```text
React + TypeScript + Tailwind + TanStack Table (Sandboxed Electron Renderer)
   ↕  contextBridge IPC (Restricted preload API)
Electron Main Process (Native dialogs, OS Keychain / DPAPI safeStorage, UtilityProcess manager)
   ↕  HTTP on 127.0.0.1 + Per-session random Bearer token
Local Node.js + Express + TypeScript Backend (Mongoose, Zod, ExcelJS, SheetJS)
   ↕  HTTPS / TLS (mongodb+srv://)
MongoDB Atlas (Shared cloud database across Windows & macOS)
```

### Key Security & Business Rules
- **No public website**: Runs purely as desktop software; Express binds only to `127.0.0.1`.
- **Startup PIN Lock**: Stored as a salted `crypto.scryptSync` hash and encrypted via OS credential storage (`safeStorage`: Windows DPAPI / macOS Keychain).
- **Atlas Credentials**: Stored in `.env` during local development or encrypted in OS Keychain via **Settings** in packaged builds. Never placed in React/renderer code.
- **Failed Calls Never Auto-Cancel**: Outcomes like `NO_ANSWER`, `NUMBER_UNAVAILABLE`, or `CALL_BACK_LATER` keep the order in `PENDING` or `CONTACTING_CUSTOMER`. Only manual user confirmation cancels an order.
- **Confirmed-Only Export**: Only `CONFIRMED` orders are eligible for Excel export. Export batches start as `GENERATED` and only mark `orders.exportedAt` after you explicitly click **Mark Batch as Processed**.
- **Optimistic Concurrency**: Order updates include `expectedVersion`; concurrent edits between your Windows and macOS laptops return `409 VERSION_CONFLICT` instead of silently overwriting newer data.

---

## Prerequisites & Setup

1. **Node.js**: v20+ (tested on Node v24.12.0 / npm 11.6.2).
2. **MongoDB Atlas**:
   - Create a cluster (M0 Free Tier or higher) and a database user with `readWrite` permission scoped strictly to your `privateprofit` database.
   - In **Network Access**, restrict to your known IP addresses for production (temporary `0.0.0.0/0` may be used only during initial dynamic-IP testing).
3. **Environment File (Local Development)**:
   ```powershell
   Copy-Item .env.example .env
   ```
   Set `MONGODB_URI` inside `.env` (never commit `.env` to Git).
4. **Install Dependencies**:
   ```powershell
   npm install
   ```

---

## Development & Testing Commands

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Starts local Express backend (`tsx watch`), Vite dev server (`localhost:5173`), and Electron desktop window |
| `npm run start:prod-preview` | Compiles all workspaces and launches Electron using the production `frontend/dist` and `backend/dist` bundles |
| `npm run typecheck` | Runs TypeScript typechecking across `shared`, `backend`, `frontend`, and `electron` |
| `npm run build` | Builds all 4 workspaces |
| `npm test` | Runs Vitest unit/API/UI tests for `backend` and `frontend` |
| `npm run rebuild:node` | Rebuilds `better-sqlite3` for your local Node.js runtime |
| `npm run rebuild:electron` | Rebuilds `better-sqlite3` for Electron's Node ABI |

### Native SQLite Rebuild (`better-sqlite3`)
`better-sqlite3` is a native C++ addon compiled against a specific Node ABI. Run `npm run rebuild:node` before running backend Vitest tests (`npm test`) or standalone Node dev (`npm run dev`), and run `npm run rebuild:electron` before running `npm run start:prod-preview`, `npm run pack:dir`, or `npm run dist:win` / `npm run dist:mac` if Electron reports a `NODE_MODULE_VERSION` mismatch.

---

## Daily Order Workflow

1. **Unlock**: Enter your 4–8 digit startup PIN (created on first launch).
2. **Import Orders**: Open **Import Orders**, select your `.numbers`, `.xlsx`, `.xls`, or `.csv` file, review the auto-mapped columns (or load/save a preset), inspect **Valid / Invalid / Duplicate** rows, and click **Confirm & Import**.
3. **Call & Confirm**: Open **Pending Orders** → **Call / Edit**, copy or dial the customer phone number, record the **Call Outcome** and notes, assign **Province / District / City** and manual **Priority**, and click **Confirm Order** (or **Cancel Order** with confirmation).
4. **Export Excel**: Open **Export Excel**, choose **Standard PrivateProfit Excel** or **Courier Upload Format (`excel_upload`)**, save the `.xlsx` file, verify it, and click **Mark Batch as Processed**.
5. **Backup**: Use **Settings → Download JSON Backup** regularly if running on Atlas M0 Free Tier.

---

## Building Desktop Installers

### Windows Installer (`.exe`)
Run on Windows:
```powershell
npm run dist:win
```
Output is generated in `release/` (e.g., `PrivateProfit-Setup-0.1.0-win-x64.exe`).

### macOS Installer (`.dmg`)
Run on macOS (Xcode Command Line Tools required):
```bash
npm run dist:mac
```
Output is generated in `release/` (e.g., `PrivateProfit-0.1.0-mac-universal.dmg`).
> **Note on macOS Signing & Notarization**: Unsigned `.dmg` builds work locally on your own Mac (right-click → Open on first launch), while distributing outside your machine requires an Apple Developer ID certificate and notarization (`CSC_LINK` / `APPLE_ID` environment variables).

---

## Troubleshooting

- **Atlas Connection Error**: Verify `MONGODB_URI` in `.env` (or re-save it in **Settings**), check internet connectivity, and ensure your current home/hotspot IP is allowed in MongoDB Atlas Network Access.
- **409 Version Conflict**: Another device updated the same order while you had it open. PrivateProfit automatically refreshes the latest record so you can review before saving again.
- **`.numbers` File Issues**: PrivateProfit parses Apple `.numbers` directly via SheetJS; if a file uses an unsupported custom sheet layout, export it to `.xlsx` or `.csv` from Apple Numbers and import that file.
