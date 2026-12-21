# Pharmacy Management System

A complete management system for a pharmacy — medicines and stock, purchases and supplier accounts, customers, a fast point-of-sale with credit sales and returns, and rich profit reports (daily to yearly, custom ranges, charts, Excel export and print/PDF) — built to run on the pharmacy's own computer, in **Pashto, Dari and English**.

![Dashboard](docs/screenshots/dashboard.png)

## The problem

Many small pharmacies still track stock, expiry dates and daily profit in paper notebooks. Expired medicines get sold by mistake, stock counts drift away from reality, supplier and customer balances live in someone's memory, and the owner cannot answer a simple question at the end of the day: *what did we sell today, and what profit did we make?*

## The solution

A full-stack web application that runs locally (no internet needed) and handles the whole workflow:

- **Medicines & stock** — every medicine with its batches and expiry dates; entry by **barcode scanner or keyboard**, with an online barcode lookup that pre-fills name and company for new products; opening stock is recorded as a proper purchase, so the books are right from day one
- **Purchases** — stock enters only through purchases from suppliers, recorded batch by batch, with full history, search by invoice / supplier / date, a detail view, and **edit & delete** that move stock by differences only and refuse to touch units already sold
- **Returns to supplier** — stock can be sent back from a purchase's detail view; supplier balances are re-computed net of returns automatically
- **Purchase guards** — entering the same invoice number twice for one supplier is **blocked by the database** (no duplicate invoice for the same supplier); an expiry date that is close raises a warning, and an **already-expired medicine can no longer be recorded at all** — neither in a purchase nor as opening stock
- **Never below cost** — the sale price can never be set below cost: not in the Purchase form (where the sale price is editable per medicine, pre-filled with the current price), not on the Medicines page, and not through a Sales discount, which the server rejects if it would push the bill below its FEFO cost
- **Supplier accounts** — every supplier shows total purchases, total paid and the balance still owed; payments are recorded against the balance, never more than what is due. A supplier who was overpaid (or whose goods were returned) shows a credit balance instead of a hidden zero
- **Point of sale** — scan a barcode and the medicine lands on the bill (the search box refocuses itself, so scanning needs no clicks); selling follows **FEFO** (first-expiry, first-out), and **expired batches can never be sold**
- **Printed receipts** — a clean 80 mm Senan-style invoice with the pharmacy's name, address and phone, invoice number and date, and Subtotal / Discount / Net Total / Old Balance / Net Balance; reprintable for any bill, any time
- **Credit (پور) sales** — a named customer can pay part now and the rest later; the bill shows its remaining balance, later payments are recorded against it, and every customer's total due is visible on the Customers page
- **Sale Invoice** — Excel-style medicine search and bill grid; the price of a medicine can be changed on the bill itself (for a friend or family member) without changing its stored price, and every line has its own **Dis%**; the purchase price shows in search for admin/pharmacist only
- **Separate pages for every job** — Sales Return, Purchase Return, Customer Voucher (collecting credit), Company Voucher (paying a supplier), Add Stock, Purchase Stock and an Available Stock Report; newest work always appears first
- **Sales returns & void** — a bill can be corrected after the fact: returned items go back into the exact batch they were sold from (never more than was sold), or a mistaken bill can be **voided** in one click, returning everything to the shelf; returned and voided bills are marked in the list, and reports exclude them truthfully. Returns are always net of the bill's discount, so a return never refunds more than was paid
- **Customers** — a register with search by name or phone, a full purchase history per customer, dues at a glance, and edit / soft-delete
- **Expiry dates page & write-off** — every batch in one list, flagged OK / warning / critical / expired with a per-medicine warning period (in months, default 3); expired stock is **written off** formally — quantity, reason and user recorded in a history — instead of silently disappearing
- **Reports** — **daily, weekly (Saturday–Friday), monthly and yearly** reports plus a **custom date range**, with revenue, cost of goods, **real profit** (each sale keeps a snapshot of its batch cost, so reports stay correct even when prices change) and the **profit-margin %** on the summary cards
- **Charts & breakdowns** — a bar chart of revenue and profit per day or month (negative-profit days turn red), **Top medicines** by profit for every period, and **purchases per supplier** (bought, returned, net, paid) so both sides of the money are visible
- **Stock value report** — what the shelf is worth right now: cost value, sale value and expected profit per medicine, with the value of stock expiring within 90 days and of expired stock shown separately — the report that exposes medicines priced at or below cost
- **Print, PDF & Excel** — every report prints on A4 (or saves as PDF) with the pharmacy's header, and exports to **Excel (.xlsx)** with Summary, detail, Medicines and Purchases sheets; long tables sit in scroll boxes that show six records at a time
- **Day Close** — at the end of the day the cash is reconciled (till + customer payments − refunds − supplier payments = expected cash) against the counted cash, and the stock is checked against the ledger; a closed day blocks new sales, returns, voids, payments, purchases and write-offs touching that date, and only an admin can reopen it
- **Automatic backup & audit log** — one database dump per calendar day, kept for 7 days, and an audit log of who did what, viewable by the admin in Settings
- **Settings & user management** — every user can change their own password and interface language; admins manage the pharmacy's branch details and user accounts (roles: admin / pharmacist / cashier, with activate / deactivate). Changing a password signs out every other session at once
- **Backup & restore** — a full database backup can be downloaded from inside the app; restoring one is admin-only
- **Login on every run** — closing the tab or browser signs the user out, so the next launch always asks for a username and password; language, theme and the phone-app server address stay remembered
- **Dark / light mode** — a toggle in the top bar switches the whole app between light and dark; the choice is remembered
- **Three languages** — Pashto (default, RTL), Dari (RTL) and English (LTR), switchable at any time; phone numbers are validated system-wide (exactly 10 digits)
- **Multi-branch & central dashboard** — branches are managed from Settings; the Main Branch admin sees every branch's daily figures and day-close state in one central panel, and user management works across branches
- **Branch approvals** — anything a child branch enters (new medicines, purchases) stays **pending** until the Main Branch admin accepts it: it counts in no stock figure and cannot be sold until then. Each child branch's day (sold / bought / revenue / profit) is likewise reviewed by the boss, and a rejected entry goes back to the branch with the boss's reason for correction. The Main admin gets an in-app notification (badge + queue) whenever something waits
- **Per-branch reports** — the Main Branch admin can switch the whole Reports page (every period, stock value, Excel export and print) to any branch and read that branch's figures; a child branch always sees only its own, and closing a day stays each branch's own action
- **Daily summary to WhatsApp** — a dedicated WhatsApp section (in the menu for every user, cashiers included): pick any date, see a preview of the exact message, and send the day's full summary to each owner — sales, profit, returns, cash, credit given, customer payments, purchases, supplier payments, expected till cash and the day-close state. The Main Branch admin manages the owners' numbers on the same page (a list — a pharmacy can have more than one owner). The Daily report keeps its own send button for the viewed date and, for the Main admin, any branch. Each branch sends its own day; another branch's summary carries sales and purchases only, never its cash figures. A cashier's report covers only their own sales
- **Cashier privacy, by role** — cashiers see their own sales and their own profit on the Dashboard; cost prices, stock value, purchases, suppliers and other users' figures stay hidden from them

## Screenshots

| Login (Pashto) | Medicines |
| --- | --- |
| ![Login](docs/screenshots/login.png) | ![Medicines](docs/screenshots/medicines.png) |

| Point of sale | Reports |
| --- | --- |
| ![Sales](docs/screenshots/sales.png) | ![Reports](docs/screenshots/reports.png) |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite |
| Backend | Node.js, Express |
| Database | MySQL 8 (InnoDB) |
| Reports export | ExcelJS (server-generated .xlsx) |
| Auth | JWT + bcrypt password hashing, role-based access (admin / pharmacist / cashier) |
| Mobile | Android app (Capacitor) and phone-browser access over the pharmacy Wi-Fi |

## Design decisions

- **Stock is a ledger, not a number.** Every stock movement is an append-only row in `stock_transactions`; batch quantities are a cache that can always be reconciled against the ledger.
- **Money is computed, never typed twice.** Supplier dues, customer dues and report figures are always derived from the underlying documents (purchases, sales, payments, returns) — there is no editable "balance" field anywhere to drift out of sync. Money is rounded to cents at the point of computation.
- **Sales and purchases are single database transactions** — a bill is recorded completely or not at all, so a crash can never corrupt stock.
- **FEFO allocation with row locks** — the earliest-expiring sellable batch is always sold first, and expired stock is excluded in the query itself, not just hidden in the UI.
- **Expiry is guarded at every door** — it cannot be *entered* (past dates are rejected), it is *watched* (per-medicine warning windows on the dashboard and the expiry page), it cannot be *sold* (FEFO skips it), and it leaves the books only through a recorded *write-off*.
- **Branch-scoped data** — every record carries a `branch_id` taken from the user's login token (never from the request), so the same system serves one pharmacy or many branches without mixing data.
- **Backup that is actually tested** — an in-app `mysqldump` backup, with a restore into a separate test database verified end-to-end.
- **Automated tests** — `npm test` in the `server` folder runs 31 tests against a separate `pharmacy_db_test` database, covering FEFO, oversell/over-return rejection, reports netting, day close, roles and cashier scoping, branches and the Main-admin-only branch-management guard, branch-scoped user administration and audit log, the central dashboard, the approval workflow, per-branch report reading, purchase edits re-pending the reviewed day, the owners WhatsApp numbers guard and the WhatsApp summary route, and the supplier added-date.

## Run it locally

**Prerequisites:** Node.js v24 LTS (the tested line; Node 26 is untested with this codebase), MySQL 8, and Git.

```bash
git clone https://github.com/hakimullahhemat13/pharmacy-system.git
cd pharmacy-system
```

### Windows (one click)

Run **`Setup.bat`** from the project folder. It checks the Node.js version, creates the `pharmacy_db` database, the dedicated app user and `server/.env` if they do not exist yet (existing ones are left untouched), installs the packages, creates the first admin user if there are no users yet, and puts a **Hasand Pharmacy** shortcut on the desktop. Then start the system from that shortcut and log in.

### Manual setup (any OS)

**1. Database** — create the database and load the schema:

```sql
CREATE DATABASE pharmacy_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

```bash
mysql -u root -p pharmacy_db < database/schema.sql
```

Create a dedicated app user (do not use root) and grant it access to `pharmacy_db`.

**2. Backend:**

```bash
cd server
copy .env.example .env   # then fill in DB_PASSWORD and a long JWT_SECRET
npm install
npm run dev              # http://localhost:5000  — check /api/health
```

**3. First admin user** (run once, from the `server` folder, with the
`ADMIN_USERNAME`, `ADMIN_FULL_NAME` and `ADMIN_PASSWORD` environment
variables set):

```bash
node scripts/create-admin.js
```

**4. Frontend:**

```bash
cd ../client
npm install
npm run dev              # http://localhost:5173
```

Log in with the admin user and the system is ready.

## API overview

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/login`, `GET /api/auth/me` |
| Medicines | `GET/POST /api/medicines`, `PUT/DELETE /api/medicines/:id` (search + exact barcode lookup, opening stock) |
| Stock | `GET /api/stock`, `GET /api/stock/all-batches`, `POST /api/stock/batches/:batchId/write-off`, `GET /api/stock/write-offs` |
| Suppliers | `GET/POST /api/suppliers`, `GET/PUT /api/suppliers/:id`, `POST /api/suppliers/:id/payment` |
| Purchases | `GET/POST /api/purchases`, `GET/PUT/DELETE /api/purchases/:id`, `POST /api/purchases/:id/return` |
| Sales | `GET/POST /api/sales`, `POST /api/sales/:id/return`, `POST /api/sales/:id/payment`, `POST /api/sales/:id/void` |
| Customers | `GET/POST /api/customers`, `GET /api/customers/:id/history`, `PUT/DELETE /api/customers/:id` |
| Reports | `GET /api/reports/daily`, `/weekly`, `/monthly`, `/yearly`, `/range`, `/medicines`, `/purchases`, `/stock-value`, `GET /api/reports/export` (Excel) |
| Settings | `POST /api/settings/password`, `PUT /api/settings/language`, `GET/PUT /api/settings/branch`, `GET/POST /api/settings/users` |
| Branches | `GET/POST /api/branches`, `PUT/DELETE /api/branches/:id` (admin only), `GET /api/reports/central` (central dashboard) |
| Approvals | `GET /api/approvals/pending`, `GET /api/approvals/counts`, `GET /api/approvals/my-branch`, `POST /api/approvals/medicines/:id/accept|reject`, `POST /api/approvals/purchases/:id/accept|reject`, `POST /api/approvals/days/accept|reject|resubmit` |
| Backup | `GET /api/backup/download`, `POST /api/backup/restore` (restore: admin only) |

## Status & roadmap

Phase 1 (local, single computer) is **complete and in daily-test use**: medicines, purchases with guards, supplier accounts, point of sale with receipts, credit sales, returns and voids, customers, expiry tracking with write-offs, reports with charts, per-period medicine and supplier breakdowns, a stock-value report, Excel export and print/PDF, settings with user management, and in-app backup & restore — all verified live, in three languages.

Phase 2 step 1 is also **live**: multi-branch operation with the Main Branch approval workflow, per-branch reports and a central dashboard, plus phone access (browser over Wi-Fi and an Android app). The system runs live at Hasand Pharmacy in Khost.

Planned next: cloud sync, only when a pharmacy needs it — the local computer stays the primary record either way.
