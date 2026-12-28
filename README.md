# Pharmacy Management System (HPMS)

A complete management system for a pharmacy — medicines and stock, purchases and supplier accounts, customers, a fast point-of-sale with credit sales and returns, and rich profit reports (daily to yearly, custom ranges, charts, Excel export and print/PDF) — built to run on the pharmacy's own computer, in **Pashto, Dari and English**.

Built by **Hemat Software House**. The interface is a purple, collapsible-sidebar design with grouped menus, a top bar for language, search and alerts, and a footer credit on every page.

<!-- Screenshots: replace docs/screenshots/dashboard.png, login.png, medicines.png,
     sales.png and reports.png with current screenshots taken from the demo
     database only (never real pharmacy data), then restore the image embeds. -->

## The problem

Many small pharmacies still track stock, expiry dates and daily profit in paper notebooks. Expired medicines get sold by mistake, stock counts drift away from reality, supplier and customer balances live in someone's memory, and the owner cannot answer a simple question at the end of the day: *what did we sell today, and what profit did we make?*

## The solution

A full-stack web application that runs locally (no internet needed) and handles the whole workflow. The local computer and its local MySQL database are always the primary record; online and multi-branch use is built in for when a pharmacy needs it, and cloud sync is only added when someone actually needs it.

- **Dashboard** — customers' total balance and companies' total balance cards, stock value shown as **sale value** with **purchase cost** below it, and monthly charts for the year: **monthly sales** as a line chart and **monthly profit** as a column chart (January–December). Cashiers see only their own sales and profit; balance cards and charts are for admin/pharmacist
- **Grouped menu** — Dashboard; **Transaction management** expanding to unapproved, approved and rejected transactions; Sale Invoice with Sales Return; Customers with Customer Voucher; Medicines, Expiry dates and Add Stock; Purchase Stock with Purchase Return; Company Voucher, Available Stock Report, Suppliers and **Company bills** directly below Suppliers; Reports, WhatsApp, Backup and Settings, each in its own section. The sidebar collapses to icons only (brand shown as **HPMS**), with the submenu opening beside the icon; clicking elsewhere hides it
- **Top bar** — dark/light toggle, fullscreen, language dropdown with flag images (**English, Pashto, Dari** — language is changed only here), a global search, and small scrollable dropdown lists for finishing/low-stock items, expiring items, rejected transactions (voided bills) and unapproved transactions (the red bell; Main Branch admin only). Every header, detail label and list footer follows the selected language
- **Global search with representative** — search medicines, customers and companies from the top bar and jump to the matching page. Choosing a representative (branch) searches only that branch's medicines, customers and companies; with none chosen, search stays in your own branch. Only the Main Branch admin can look into another branch this way
- **Transaction management** — unapproved, approved and rejected transactions each have their own page, with search, print, PDF, Excel, copy and page-size controls and working pagination (10 per page by default). Unapproved entries are accepted or rejected with green ✓ / red ✕ buttons. On screen, numbered lists count newest-first (Z–A); in print, numbering starts from 1
- **Company bills** — every bill bought from a company, arranged as today's bills, this month's bills, this year's bills and by date. Clicking a company (for example Kabul Pharma) shows all of its bills, with the bills' **Total** shown — so "how many bills did we buy from this company, and for how much?" is answered in one click, even after a year or more
- **Medicines & stock** — every medicine with its batches and expiry dates; entry by **barcode scanner or keyboard**, with an online barcode lookup that pre-fills name and company for new products. Stock is added only through **Add Stock** (no company bill) or **Purchase Stock** (bought from a company on a bill), so the books are right from day one
- **Purchases** — stock enters batch by batch, with full history, search by invoice / supplier / date, a detail view, and **edit & delete** that move stock by differences only and refuse to touch units already sold
- **Purchase guards** — entering the same invoice number twice for one supplier is **blocked by the database** (no duplicate invoice for the same supplier); an expiry date that is close raises a warning, and an **already-expired medicine can no longer be recorded at all**
- **Never below cost** — the sale price can never be set below cost: not in the Purchase form (where the sale price is editable per medicine when rebuying, pre-filled with the current price), not on the Medicines page, not by changing the price on a sales bill, and not through a discount, which the server rejects if it would push the bill below its FEFO cost. Cost figures stay hidden from cashiers, and a sale with no discount is always allowed
- **Supplier accounts** — every supplier shows total purchases, total paid and the balance still owed. The due is signed: a negative due means the supplier owes the pharmacy (overpaid, or goods returned), instead of a hidden zero. Payments are recorded on the **Company Voucher** page, with payment history
- **Point of sale** — scan a barcode and the medicine lands on the bill (the search box refocuses itself, so scanning needs no clicks); selling follows **FEFO** (first-expiry, first-out), and **expired batches can never be sold**
- **Sale Invoice** — Excel-style medicine search and bill grid (search narrower, bill wider); the price of a medicine can be changed on the bill itself (for a friend or family member) without changing its stored price — the original price shows struck through — and every line has its own **Dis%**, shown on the printed bill. The purchase price shows in the search list for admin/pharmacist only, never in the bill section
- **Printed receipts** — a clean invoice with the pharmacy's name, address and phone, invoice number and date, and Subtotal / Discount / Net Total / Old Balance / Net Balance; reprintable for any bill, any time. Printouts follow the selected language: Pashto UI prints Pashto, English UI prints English, Dari UI prints Dari
- **Credit (پور) sales** — a named customer can pay part now and the rest later; the bill shows its remaining balance, later payments are collected on the **Customer Voucher** page, and every customer's total due is visible on the Customers page
- **Separate pages for every job** — Sales Return, Purchase Return, Customer Voucher, Company Voucher, Add Stock, Purchase Stock and an Available Stock Report (per-batch stock with footer totals; expired batches are excluded from the footer). Newest work always appears first, and each job lives in exactly one place — returns only on the Return pages, stock only through Add Stock / Purchase Stock, voucher payments only on the Voucher pages
- **Sales returns & void** — a bill can be corrected after the fact: returned items go back into the exact batch they were sold from (never more than was sold), or a mistaken bill can be **voided** in one click, returning everything to the shelf. Return bill search matches invoice, customer/company, medicine name, generic name and barcode, and each bill in the list shows its medicines; the remaining quantity drops with each return. A return first cancels the bill's due, and only the excess is refunded in cash, so a return never refunds more than was paid. Voided bills appear under rejected transactions
- **Customers** — a register with search by name or phone, a full purchase history per customer, dues at a glance, and edit / soft-delete
- **Expiry dates page & write-off** — every batch in one list, flagged OK / warning / critical / expired with a per-medicine warning period (in months, default 3); expired stock is **written off** formally — quantity, reason and user recorded in a history — instead of silently disappearing. Write-offs do **not** count in profit
- **Reports** — **daily, weekly (Saturday–Friday), monthly and yearly** reports plus a **custom date range**, with revenue, cost of goods, **real profit** (each sale keeps a snapshot of its batch cost, so reports stay correct even when prices change) and the **profit-margin %** on the summary cards
- **Charts & breakdowns** — a chart of revenue and profit per day or month, **top medicines** by profit for every period, and **purchases per supplier** (bought, returned, net, paid) so both sides of the money are visible
- **Stock value report** — what the shelf is worth right now: cost value, sale value and expected profit per medicine, with the value of stock expiring within 90 days and of expired stock shown separately
- **Print, PDF & Excel** — every report prints on A4 (or saves as PDF) with the pharmacy's header, and exports to **Excel (.xlsx)** with Summary, detail, Medicines and Purchases sheets. Excel export includes all medicines
- **Day Close** — at the end of the day the cash is reconciled (till + customer payments − refunds − supplier payments = expected cash) against the counted cash, and the stock is checked against the ledger; a closed day blocks anything touching that date
- **Automatic backup & audit log** — one database dump per calendar day, kept for 7 days, and an audit log of who did what
- **Backup & restore** — every user may download a full database backup from inside the app; restoring one and the automatic-backup controls are admin-only
- **Settings & user management** — every user can change their own password; admins manage the pharmacy's branch details and user accounts (roles: admin / pharmacist / cashier, with activate / deactivate), with **Create user** at the top of its section. Passwords are bcrypt hashes — never readable, only resettable — and changing a password signs out every other session at once
- **Login on every run** — closing the tab signs the user out, so the next launch always asks for a username and password; pressing F5 stays logged in
- **Dark / light mode** — a toggle in the top bar switches the whole app between light (default) and dark; the choice is remembered, and printing is always black-on-white
- **Three languages** — Pashto (default, RTL), Dari (RTL) and English (LTR), switchable at any time from the top bar; phone numbers are validated system-wide (exactly 10 digits)
- **Multi-branch** — one pharmacy, multiple branches. Only the Main Branch admin approves child-branch entries, creates branches and browses other branches' reports; a child branch never creates a branch and sees only its own users and data
- **Branch approvals** — anything a child branch enters (new medicines, purchases) stays **pending** until the Main Branch admin accepts it from the unapproved-transactions bell: it counts in no stock figure and cannot be sold until then. Each child branch's day summary likewise goes to the boss for review
- **Daily summary to WhatsApp** — a dedicated WhatsApp section (in the menu for every user, cashiers included): pick any date, preview the exact message, and send the day's summary — sales, profit, returns, cash, credit given, customer payments, purchases, supplier payments and expected till cash. Admins/pharmacists send the branch-wide report with profit; a cashier sends only his own day
- **Cashier privacy, by role** — cashiers see their own sales and their own profit only; cost prices, stock value, purchases, suppliers, return/void/payment pages and other users' figures stay hidden from them. Roles are enforced on the server, not just hidden in the menu

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 18, TypeScript, Vite |
| Backend | Node.js, Express |
| Database | MySQL 8 (InnoDB) |
| Reports export | ExcelJS (server-generated .xlsx) |
| Auth | JWT + bcrypt password hashing, role-based access (admin / pharmacist / cashier) |
| Mobile | Phone-browser access over the pharmacy Wi-Fi / Tailscale; Android app (Capacitor) |

## Design decisions

- **Stock is a ledger, not a number.** Every stock movement is an append-only row in `stock_transactions`; batch quantities are a cache that can always be reconciled against the ledger.
- **Money is computed, never typed twice.** Supplier dues, customer dues and report figures are always derived from the underlying documents (purchases, sales, payments, returns) — there is no editable "balance" field anywhere to drift out of sync. Money is rounded to cents at the point of computation.
- **Sales and purchases are single database transactions** — a bill is recorded completely or not at all, so a crash can never corrupt stock.
- **FEFO allocation with row locks** — the earliest-expiring sellable batch is always sold first, and expired stock is excluded in the query itself, not just hidden in the UI.
- **Expiry is guarded at every door** — it cannot be *entered* (past dates are rejected), it is *watched* (per-medicine warning windows, the top-bar expiring list and the expiry page), it cannot be *sold* (FEFO skips it), and it leaves the books only through a recorded *write-off* that does not count in profit.
- **Branch-scoped data** — every record carries a `branch_id` taken from the user's login token (never from the request), so the same system serves one pharmacy or many branches without mixing data.
- **Newest first, one place for every job** — new sales, purchases, customers, suppliers, medicines, stock, approvals, branches and users appear at the top of their lists, and when a new page replaces an old in-page workflow, the old duplicate is removed.
- **Backup that is actually tested** — an in-app `mysqldump` backup, with a restore into a separate test database verified end-to-end.
- **Automated tests** — `npm test` in the `server` folder runs the test suite against a separate `pharmacy_db_test` database, covering FEFO, oversell/over-return rejection, reports netting, day close, roles and cashier scoping, branches and the Main-admin-only branch-management guard, branch-scoped user administration and audit log, the approval workflow, per-branch report reading, and the WhatsApp summary route.

## Run it locally

**Prerequisites:** Node.js v24 LTS (the tested line; Node 26 is untested with this codebase), MySQL 8, and Git.

```bash
git clone https://github.com/hakimullahhemat13/pharmacy-system.git
cd pharmacy-system
```

### Windows (one click)

Run **`Setup.bat`** from the project folder. It checks the Node.js version, creates the `pharmacy_db` database, the dedicated app user and `server/.env` if they do not exist yet (existing ones are left untouched — never copy `server/.env` from another computer), installs the packages, creates the first admin user if there are no users yet, adds the firewall rule, and puts a **Hasand Pharmacy** shortcut on the desktop. Then start the system from that shortcut and log in.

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
| Medicines | `GET/POST /api/medicines`, `PUT/DELETE /api/medicines/:id` (search + exact barcode lookup) |
| Stock | `GET /api/stock`, `GET /api/stock/all-batches`, `GET /api/stock/expiring`, `POST /api/stock/batches/:batchId/write-off`, `GET /api/stock/write-offs` |
| Suppliers | `GET/POST /api/suppliers`, `GET/PUT /api/suppliers/:id`, `POST /api/suppliers/:id/payment` |
| Purchases | `GET/POST /api/purchases`, `GET/PUT/DELETE /api/purchases/:id`, `POST /api/purchases/:id/return` |
| Sales | `GET/POST /api/sales`, `POST /api/sales/:id/return`, `POST /api/sales/:id/payment`, `POST /api/sales/:id/void` |
| Customers | `GET/POST /api/customers`, `GET /api/customers/:id/history`, `PUT/DELETE /api/customers/:id` |
| Reports | `GET /api/reports/daily`, `/weekly`, `/monthly`, `/yearly`, `/range`, `/medicines`, `/purchases`, `/stock-value`, `GET /api/reports/export` (Excel) |
| Settings | `POST /api/settings/password`, `PUT /api/settings/language`, `GET/PUT /api/settings/branch`, `GET/POST /api/settings/users` |
| Branches | `GET/POST /api/branches`, `PUT/DELETE /api/branches/:id` (admin only) |
| Approvals | `GET /api/approvals/pending`, `GET /api/approvals/counts`, `GET /api/approvals/my-branch`, `POST /api/approvals/medicines/:id/accept\|reject`, `POST /api/approvals/purchases/:id/accept\|reject`, `POST /api/approvals/days/accept\|reject\|resubmit` |
| Backup | `GET /api/backup/download` (every user), `POST /api/backup/restore` (admin only) |

## Status & roadmap

The system is **complete and in live use at Hasand Pharmacy in Khost**: medicines, purchases with guards, supplier and customer accounts, point of sale with receipts, credit sales, returns and voids, expiry tracking with write-offs, reports with charts, Excel export and print/PDF, transaction management, company bills, settings with user management, and in-app backup & restore — all in three languages, running offline on the pharmacy's own computer.

Multi-branch operation with the Main Branch approval workflow and per-branch reports is built in, ready when a pharmacy needs a second branch.

Planned next: cloud sync, only when a pharmacy needs it — the local computer stays the primary record either way.

---

© Hemat Software House — designed and built by Hakimullah Hemat.
