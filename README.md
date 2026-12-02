# SariStone — Batches 1, 2, 3, 4, 5 & 6

Foundation, admin side, store-owner sign-up and sign-in, plans, subscriptions, and manual QR payments (Batch 1), plus products, fast sales, inventory and stock movements, alerts, and a real store dashboard (Batch 2), plus utang/customers, suppliers and restock purchases (Batch 3), plus expenses, store settings and store reports (Batch 4), plus barcode scanning and receipt printing (Batch 5), plus helper/cashier sign-in, multiple stores and the offline sales queue (Batch 6).

**Provisional decisions — please confirm before going live:**

- App name: **SariStone** (chosen 2026-11-30; ties to Re-Stone and the infinite-stone logo).
- Plans: **Store Free ₱0, 1 month only**, and **Store Pro ₱100/month**.
- Trial rule (copied from AcadSync): Free counts as the trial. One 30-day free window per store from its first subscription. Free is once ever — it is refused whenever the store has any prior subscription, on the owner and admin paths alike. A Pro trial only runs for what is left of the window.
- Invoices are due in 7 days, then the subscription expires. Only full payments. Extending a subscription adds months without payment.

## Stack

Angular 22 frontend, Express 5 + pg Node.js backend, PostgreSQL. All amounts in pesos. Dates use Asia/Manila.

## First setup (Windows, Git Bash)

Stop any terminals running the old copy first, so they do not keep serving old files. Unzip this folder fresh, then open two terminals: one in `backend`, one in `frontend`.

### Backend

```bash
cd backend
npm install
```

Copy `.env.example` to `.env` and fill it in:

```bash
cp .env.example .env
```

`.env` needs:

```
DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DATABASE
DB_SSL=true
JWT_SECRET=a-long-random-secret
APP_TIMEZONE=Asia/Manila
FRONTEND_URL=http://localhost:4200
TRUST_PROXY=false
```

Rules that have bitten before:

- If a value contains `#`, wrap the whole value in double quotes, or the rest is cut off.
- In Git Bash, do not paste commands with `!!` inside double quotes — Git Bash rewrites it.
- Never share your real `.env` or database password in chat. The seed below uses the two admin accounts from `.env` only.

Run the migrations, then the seed. Expect `Applied 001_foundation.sql`, `Applied 002_billing.sql`, `Applied 003_products_sales.sql`, `Applied 004_utang_suppliers.sql`, `Applied 005_expenses_reports.sql`, `Applied 006_helpers_offline.sql` and `Applied 007_multiple_stores.sql` on a fresh install. On an existing Batch 4 install only `006_helpers_offline.sql` and `007_multiple_stores.sql` are applied (001–005 are already recorded); no re-seed and no re-upload is needed.

```bash
npm run migrate
npm run seed
```

The seed reads `SEED_SUPER_USER_*` and `SEED_ADMIN_*` from `.env` (name, email, password). Seed passwords must be at least 8 characters with a letter and a number. Only these two admin accounts are created. There is no public admin sign-up.

Start the API:

```bash
npm run dev
```

The API listens on port 3000. Password-reset links print in the backend console until SMTP is set (set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` in `.env` to send real emails).

### Frontend

```bash
cd frontend
npm install
npm start
```

`npm install` picks up the one new dependency in Batches 5–6: `@zxing/browser` (barcode camera scanning). The backend has no new dependency.

Open http://localhost:4200. The admin sign-in is at `/login`; store-owner sign-in is at `/store/login`; a store creates an account at `/store/create-account`; helper (cashier) sign-in is at `/helper/login`.

## Deploying (later)

- In `frontend/src/environments/environment.production.ts`, set `apiUrl` to your live API address. It must end with `/api`.
- On the API host, set `FRONTEND_URL` to the single live frontend address only (no comma-separated list — password-reset emails use the whole value as one address).
- After every deploy, re-upload the payment QR code in live Settings if it was stored as a file; in Batch 1 it lives in the database, so it survives redeploys. Payment screenshots stay as files on the API host's disk.

## What is in Batch 1

- **Admin:** sign-in with lockout after 5 wrong attempts (15 minutes), dashboard (stores, active subscriptions, income this month, payments awaiting confirmation), stores (view, restrict with reason, unrestrict, reset password), plans, per-store subscriptions (add, extend, cancel, change plan), payments and invoices (confirm/reject QR payments, hand-recorded payments), reports with CSV, announcements, activity log, settings (payment QR code stored in the database), admin accounts (Super User only).
- **Store owner:** public Create Account with Choose Plan creating a real subscription, sign-in on a separate token, dashboard with a real subscription card and announcements and a plain "no products yet" state (Batch 2 replaced this with real sales, profit, alert, best-seller and recent-sale numbers), store profile, plans, payments and invoices in the Receipt-First design — pay with the admin's QR code, upload a screenshot (max 2 MB) plus a reference number, wait for confirmation, resubmit after a rejection.
- **Payments are manual QR only.** There is no payment gateway in Batch 1.

## What is in Batch 2

- **Products:** add, edit, search, category filter and low-stock filter. Each product has a name, category, cost, selling price, stock, unit, low-stock level, optional barcode (unique per store) and optional expiry date. Deleting a product that was ever used in a sale or has any stock movement deactivates it instead of deleting it, so past sales keep their records; a never-used product is deleted. Editing a product never changes its stock — stock moves only through sales, voids and adjustments.
- **Sell (fast sales/POS):** tap products to add them to a cart, change quantities, choose Cash, GCash or Maya, and for cash enter the amount paid with the change shown. Prices and costs always come from the product row at sale time. A sale is one transaction: stock is decremented and a stock movement is written per item. A sale is refused when an item is out of stock (the product is named), when there are no items, or when a cash payment is below the total. The receipt shows the store name, date and time, items, total, amount paid, change and payment method. Sales history shows every sale with its receipt, and voiding a sale (a reason is required) restores the stock once; a second void is refused.
- **Inventory:** stock movements (sale, void, adjustment, damaged, expired, restock, initial) with the stock left after each change, and adjustments that move stock up or down with a reason and an optional note. Stock is never allowed below 0.
- **CSV upload:** upload products with the columns `name,category,cost,price,stock,unit,low_stock_level,barcode,expiry_date`. Every row is checked first: one bad row, a duplicate barcode in the file, or a barcode already used by the store refuses the whole file and nothing is imported. A blank barcode or expiry date means none. A template with the column headers can be downloaded from the Products page.
- **Dashboard:** today's sales total, sales count and profit (selling price minus cost over completed sales today, voided sales excluded), low-stock, out-of-stock, near-expiry and expired counts, best sellers over the last 30 days, and the latest 5 sales. Alerts are derived from the products, not stored: low stock is an active product with a low-stock level above 0 and stock at or below it, out of stock is stock 0, near expiry is an expiry date within the next 30 days (inclusive) with stock above 0, and expired is an expiry date before today.
- **Chosen defaults (no confirmation needed unless Melvin says otherwise):** the near-expiry window is 30 days, best sellers cover the last 30 days, and delete means deactivate once a product has been used.


## What is in Batch 3

- **Customers and utang:** add, edit, search and deactivate customers (a customer with sales or payments is deactivated, never hard-deleted; only a never-used customer is deleted). Balances are derived, never stored: utang sale totals minus utang payments, counting only completed sales. The Utang page shows total owed and customers owing, a customer detail with a chronological ledger of utang sales and payments (with a running balance), and a record-payment form. A payment larger than the balance is refused.
- **Utang sales:** Sell gains Utang as a payment method with a customer picker. An utang sale requires an active customer of the store, refuses a customer on any other payment method, has no amount paid and no change, still decrements stock in the same transaction and still refuses insufficient stock. Voiding an utang sale removes it from the balance. The dashboard shows total utang owed and how many customers owe.
- **Suppliers and restock purchases:** add, edit, search and deactivate suppliers (same deactivate-once-used rule as customers and products). A restock purchase names an optional supplier, a date and lines of product, quantity and unit cost; one transaction records the purchase, raises stock, writes a restock movement per item, and sets each product's cost to the latest unit cost. Empty purchases, non-positive quantities, unknown products and unknown suppliers are refused. The Suppliers page holds the supplier list, the restock form and purchase history. Bottom navigation on a phone is Home, Sell, Products, Utang, My store; Suppliers (and Payments, Expenses and Reports) stay on the top navigation on desktop and one tap away from links on the Home and Products pages.

## What is in Batch 4

- **Expenses:** add, edit and delete expenses with a free-text category, amount, date and note, with date/category filters and a this-month total. Expenses feed the profit figures in reports and on the dashboard.
- **Store settings:** the My store page gains a Settings section — a receipt header printed on sale receipts (under the store name) and a default low-stock level. A new product that does not name its own low-stock level starts with the store default; an explicit level always wins. Sale receipts show the header when it is set.
- **Reports:** summary (sales total and count, sales profit, expenses total, profit, utang owed, best sellers top 5, low-stock list), sales, utang and stock reports, each for a date range defaulting to this month in Asia/Manila, with Today / This week / This month presets and custom dates. Sales, utang and stock reports download as CSV. Voided sales are excluded from every sales total and profit figure. The dashboard also shows this-month profit (sales profit minus expenses).

## What is in Batch 5

- **Barcode scanning:** a Scan barcode button on Sell and on Products, using the phone's rear camera (`@zxing/browser`, EAN-13, EAN-8, UPC-A, UPC-E, CODE-128, CODE-39). On Sell a scanned barcode adds the matching product to the cart; when no product has that barcode, the page says so and offers to create the product pre-filled with the barcode. On Products a scan opens the matching product for editing, or starts a new product with the barcode filled in; scanning while editing fills the barcode field. Typing a barcode in the search box already worked (search matches name or barcode) and still does. When the camera is unavailable or denied, the modal says so plainly and the barcode can be typed in instead. The camera needs localhost or https: over plain http on a local network, use manual entry. A real phone camera was not tested.
- **Receipt printing:** browser printing only. A Print receipt button on the Sell receipt view and on a sale in History calls the browser print dialog. The print stylesheet shows only the receipt, sized for 80mm receipt paper with small margins. The receipt shows the store name, receipt header lines when set, date and time in Asia/Manila, sale number, items with quantity, price and line total, total, payment method, amount paid and change for cash, and the customer name for utang sales. No new backend endpoint: the sale detail already carried the receipt header and customer name.

## What is in Batch 6

- **Helpers (cashiers):** migration `006_helpers_offline.sql` adds a `helpers` table (one store, username unique within the store, case-insensitively). The owner manages helpers from My store: create with a temporary password (at least 8 characters, with a letter and a number), list, deactivate/reactivate, and reset the password (owner-only; there is no email reset for helpers, and a reset ends the helper's other sessions). Helpers sign in at `/helper/login` with username and password (8-hour token, lockout after 5 wrong attempts for 15 minutes, same as owners). A helper's pages are Home, Sell and Products only, reusing the same Sell page and a read-only Products view. Helpers can see the dashboard summary, look up products, sell (including utang sales with the customer picker) and see sale history. Helpers cannot void sales, adjust inventory, add/edit/delete/import products, record utang payments, or see suppliers, purchases, expenses, reports, payments, subscriptions, settings or helpers — those routes are simply not mounted for helper tokens, and a helper token is refused on store routes (and vice versa).
- **Multiple stores:** migration `007_multiple_stores.sql` adds `stores.parent_store_id` (one level only). From My store, an owner adds another store with the same details as public sign-up (email and username unique across all stores); the new store's parent is the creating store, and a child store cannot add stores of its own. My store lists the group with the current store marked, and Switch moves to another store in the group by returning a fresh token for that store — its subscription, plans and payments then follow that store exactly as if signed in directly. Switching to a store outside the group is refused. Billing is unchanged: one store has one subscription of its own.
- **Offline sales queue:** migration `006_helpers_offline.sql` also adds `sales.client_sale_key` with a partial unique index per store. Sending the same key twice returns the sale that already exists (200) without decrementing stock again. On the phone, when a sale cannot reach the server (no response, or the phone is offline), the sale is saved in localStorage under `saristone_offline_sales`, the cart clears, and Sell shows "Saved offline — N sale(s) waiting to send". The queue sends oldest first when the phone is back online (on the `online` event and when Sell loads). A sale the server refuses stays visible with the server's message, with Retry and Discard buttons, and is never silently dropped. Only sales are queued: voids, utang payments, adjustments and all other writes stay online-only and show "You are offline" when they fail for network reasons. There is no service worker and no IndexedDB.

## Notes for later batches

- The payment QR image lives in the database (`branding_images`), so it survives redeploys. Payment screenshots stay as files in `backend/uploads` and are kept after confirmation in Batch 1.
- The app is mobile-first: single-column phone layout, bottom navigation on phones, large touch targets, mostly white with black text, with a restrained terracotta (Clay, `#a63a22`) accent on primary buttons, active navigation, prices and totals only. It is installable as a PWA (Add to Home Screen). Offline support is the sales queue only (Batch 6): there is no offline browsing or sync for anything else.
- These batches were verified on Linux with PostgreSQL. They have not yet been run on Windows or against Neon — test locally first before deploying. A real phone camera scan was not tested; only the camera-unavailable fallback was checked headlessly.
