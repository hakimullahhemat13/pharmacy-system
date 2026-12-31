// Report routes — read-only summaries over sales.
// Profit = revenue (net_total, i.e. after discount) − cost of goods sold,
// where each sale item carries the cost_price snapshot from its batch, so
// reports stay correct even if purchase prices change later.
//   GET /api/reports/daily?date=YYYY-MM-DD     (default: today)
//   GET /api/reports/monthly?year=YYYY&month=M (default: current month)
//   GET /api/reports/yearly?year=YYYY          (default: current year)
const express = require('express');
const { v4: uuidv4 } = require('uuid');

const pool = require('../db');
const { authRequired, requireRole, requireMainAdmin } = require('../middleware/auth');
const { auditLog } = require('../audit');
const { todayStr, isDayClosed, isMissingDayCloseTable } = require('../dayClose');
const { getMainBranchId } = require('../mainBranch');
const { round2 } = require('../money');

const router = express.Router();

function pad(n) { return String(n).padStart(2, '0'); }
function fmtDate(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  // Round-trip: nonexistent dates (2026-02-31) roll over in JS — reject.
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}` === value;
}

// The day after a YYYY-MM-DD date — the exclusive end of a one-day range.
function nextDayString(date) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

// Validate a custom from/to pair. Returns { start, end, from, to } with
// end exclusive (the day after `to`), or null when the pair is invalid
// or spans more than a year.
function rangeFor(fromQ, toQ) {
  const from = String(fromQ || '');
  const to = String(toQ || '');
  if (!isValidDateString(from) || !isValidDateString(to) || from > to) return null;
  const spanDays = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
  if (spanDays > 365) return null;
  const endDt = new Date(`${to}T00:00:00Z`);
  endDt.setUTCDate(endDt.getUTCDate() + 1);
  const end = `${endDt.getUTCFullYear()}-${pad(endDt.getUTCMonth() + 1)}-${pad(endDt.getUTCDate())}`;
  return { start: from, end, from, to };
}

// Returns in a period, valued at the original sale's prices: each
// 'sale_return' ledger row joins back to its sale_items row (same sale,
// same batch) for the unit_price / cost_price snapshot. Returns are counted
// on the day the return happened (the ledger row's created_at), not the
// sale day — the refund leaves the till that day.
// sellerId scopes a summary to one seller's bills (the cashier's own
// numbers on the dashboard and the sales strip). Null means the whole branch.
async function returnsForRange(branchId, start, end, sellerId = null) {
  const [rows] = await pool.query(
    `SELECT COALESCE(SUM(sr.quantity_change), 0) AS qty,
            COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value,
            COALESCE(SUM(sr.quantity_change * si.cost_price), 0) AS cost,
            COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.discount / sv.total_amount ELSE 0 END)), 0) AS discount
     FROM stock_transactions sr
     JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
     JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
     WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ?${sellerId ? ' AND sv.created_by = ?' : ''}`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  return { qty: Number(rows[0].qty), value: Number(rows[0].value), cost: Number(rows[0].cost), discount: Number(rows[0].discount) };
}

async function summaryForRange(branchId, start, end, sellerId = null) {
  const [salesRows] = await pool.query(
    `SELECT COUNT(*) AS sales_count,
            COALESCE(SUM(net_total), 0) AS revenue,
            COALESCE(SUM(discount), 0) AS discount_total
     FROM sales
     WHERE branch_id = ? AND is_deleted = 0 AND voided_at IS NULL AND sale_date >= ? AND sale_date < ?${sellerId ? ' AND created_by = ?' : ''}`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  const [itemRows] = await pool.query(
    `SELECT COALESCE(SUM(si.quantity), 0) AS items_sold,
            COALESCE(SUM(si.quantity * si.cost_price), 0) AS cost_total
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?${sellerId ? ' AND s.created_by = ?' : ''}`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  const ret = await returnsForRange(branchId, start, end, sellerId);
  const revenue = round2(Number(salesRows[0].revenue) - ret.value);
  const cost = round2(Number(itemRows[0].cost_total) - ret.cost);
  // Expired stock written off in the period is a real loss: its cost
  // value (ledger type 'expired', negative quantity) reduces profit.
  // Branch-wide only — a seller-scoped summary has no write-offs.
  let writeoffTotal = 0;
  if (!sellerId) {
    const [wo] = await pool.query(
      `SELECT COALESCE(SUM(ABS(st.quantity_change) * b.purchase_price), 0) AS v
       FROM stock_transactions st
       JOIN medicine_batches b ON b.id = st.batch_id
       WHERE st.branch_id = ? AND st.type = 'expired' AND st.created_at >= ? AND st.created_at < ?`,
      [branchId, start, end]
    );
    writeoffTotal = round2(Number(wo[0].v));
  }
  let expensesTotal = 0;
  if (!sellerId) {
    try {
      const [ex] = await pool.query(
        `SELECT COALESCE(SUM(amount), 0) AS v FROM expenses WHERE branch_id = ? AND expense_date >= DATE(?) AND expense_date < DATE(?)`,
        [branchId, start, end]
      );
      expensesTotal = round2(Number(ex[0].v));
    } catch (e) { expensesTotal = 0; }
  }
  return {
    sales_count: Number(salesRows[0].sales_count),
    items_sold: Number(itemRows[0].items_sold) - ret.qty,
    revenue,
    discount_total: round2(Number(salesRows[0].discount_total) - ret.discount),
    cost_total: cost,
    profit: round2(revenue - cost - expensesTotal),
    expenses_total: expensesTotal,
    writeoff_total: writeoffTotal,
    returns_total: round2(ret.value),
    returned_items: ret.qty,
  };
}

// Per-medicine sales for a range: quantity, revenue, cost and profit per
// medicine, with the range's returns netted off each medicine (same
// convention as the summaries). Sorted most-profitable first.
async function medicinesForRange(branchId, start, end) {
  const [rows] = await pool.query(
    `SELECT m.id AS id, m.name AS name,
            COALESCE(SUM(si.quantity), 0) AS qty,
            COALESCE(SUM(si.quantity * si.unit_price * (CASE WHEN s.total_amount > 0 THEN s.net_total / s.total_amount ELSE 0 END)), 0) AS revenue,
            COALESCE(SUM(si.quantity * si.cost_price), 0) AS cost
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     JOIN medicines m ON m.id = si.medicine_id
     WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?
     GROUP BY m.id, m.name`,
    [branchId, start, end]
  );
  const [rets] = await pool.query(
    `SELECT si.medicine_id AS mid, m.name AS name,
            COALESCE(SUM(sr.quantity_change), 0) AS qty,
            COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value,
            COALESCE(SUM(sr.quantity_change * si.cost_price), 0) AS cost
     FROM stock_transactions sr
     JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
     JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
     JOIN medicines m ON m.id = si.medicine_id
     WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ?
     GROUP BY si.medicine_id, m.name`,
    [branchId, start, end]
  );
  const retByMed = new Map(
    rets.map((r) => [String(r.mid), { id: r.mid, name: r.name, qty: Number(r.qty), value: Number(r.value), cost: Number(r.cost) }])
  );
  const out = [];
  for (const r of rows) {
    const ret = retByMed.get(String(r.id)) || { qty: 0, value: 0, cost: 0 };
    retByMed.delete(String(r.id));
    const quantity = Number(r.qty) - ret.qty;
    const revenue = round2(Number(r.revenue) - ret.value);
    const cost = round2(Number(r.cost) - ret.cost);
    if (quantity === 0 && revenue === 0) continue;
    out.push({ id: r.id, name: r.name, quantity, revenue, cost_total: cost, profit: round2(revenue - cost) });
  }
  // A medicine can be returned in this period without being sold in it
  // (sold last month, returned this month) — it still belongs here, with
  // negative figures, like a return-only day in dayBreakdown.
  for (const ret of retByMed.values()) {
    const quantity = -ret.qty;
    const revenue = round2(-ret.value);
    const cost = round2(-ret.cost);
    if (quantity === 0 && revenue === 0) continue;
    out.push({ id: ret.id, name: ret.name, quantity, revenue, cost_total: cost, profit: round2(revenue - cost) });
  }
  out.sort((a, b) => b.profit - a.profit || b.quantity - a.quantity);
  return out;
}

// What the shelves are worth right now, per medicine and in total:
// cost value = quantity on hand × the batch's purchase price. Expired
// batches still count in the total (the money was spent) but are split
// out, and only sellable batches (not expired) carry a sale value.
async function stockValue(branchId) {
  const [rows] = await pool.query(
    `SELECT m.id AS id, m.name AS name, m.sale_price AS sale_price,
            COALESCE(SUM(b.quantity_on_hand), 0) AS qty_all,
            COALESCE(SUM(b.quantity_on_hand * b.purchase_price), 0) AS cost_all,
            COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.quantity_on_hand ELSE 0 END), 0) AS qty_sellable,
            COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() THEN b.quantity_on_hand * b.purchase_price ELSE 0 END), 0) AS cost_sellable,
            COALESCE(SUM(CASE WHEN b.expiry_date < CURDATE() THEN b.quantity_on_hand * b.purchase_price ELSE 0 END), 0) AS cost_expired,
            COALESCE(SUM(CASE WHEN b.expiry_date >= CURDATE() AND b.expiry_date <= CURDATE() + INTERVAL 90 DAY THEN b.quantity_on_hand * b.purchase_price ELSE 0 END), 0) AS cost_expiring
     FROM medicines m
     JOIN medicine_batches b ON b.medicine_id = m.id AND b.branch_id = m.branch_id AND b.is_deleted = 0
     WHERE m.branch_id = ? AND m.is_deleted = 0
     GROUP BY m.id, m.name, m.sale_price
     HAVING qty_all > 0
     ORDER BY cost_all DESC`,
    [branchId]
  );
  const medicines = rows.map((r) => {
    const saleValue = round2(Number(r.qty_sellable) * Number(r.sale_price));
    return {
      id: r.id,
      name: r.name,
      quantity: Number(r.qty_all),
      cost_total: round2(Number(r.cost_all)),
      sale_value: saleValue,
      expected_profit: round2(saleValue - Number(r.cost_sellable)),
    };
  });
  const totals = {
    cost_total: round2(medicines.reduce((a, m) => a + m.cost_total, 0)),
    sale_value: round2(medicines.reduce((a, m) => a + m.sale_value, 0)),
    expected_profit: round2(medicines.reduce((a, m) => a + m.expected_profit, 0)),
    cost_expiring: round2(rows.reduce((a, r) => a + Number(r.cost_expiring), 0)),
    cost_expired: round2(rows.reduce((a, r) => a + Number(r.cost_expired), 0)),
  };
  return { totals, medicines };
}

// GET /api/reports/daily?date=YYYY-MM-DD
// Which branch a report reads: the caller's own branch, unless the
// caller is the Main Branch admin asking for another branch with
// ?branch_id=. The parameter is silently ignored for everyone else, so
// a child branch can never read another branch's figures, and an
// unknown branch id is a 400 for the Main admin rather than a silent
// fallback to their own numbers. Day Close never uses this — closing
// a day stays a local action of the branch itself.
async function resolveReportBranch(req) {
  const wanted = req.query.branch_id ? String(req.query.branch_id) : '';
  const own = req.user.branch_id;
  if (!wanted || wanted === own) return { branchId: own, error: null };
  if (req.user.role !== 'admin') return { branchId: own, error: null };
  const mainId = await getMainBranchId(pool);
  if (mainId !== own) return { branchId: own, error: null };
  const [rows] = await pool.query('SELECT id FROM branches WHERE id = ? AND is_deleted = 0 LIMIT 1', [wanted]);
  if (rows.length === 0) return { branchId: null, error: 'Unknown branch' };
  return { branchId: wanted, error: null };
}

router.get('/daily', authRequired, async (req, res) => {
  const date = req.query.date === undefined ? fmtDate(new Date()) : String(req.query.date);
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    // Cashiers may read the daily numbers (dashboard + sales strip) but only
    // their own; every other report route is admin/pharmacist only.
    const sellerId = req.user.role === 'cashier' ? req.user.sub : null;
    const summary = await summaryForRange(branchId, date, end, sellerId);
    // Cashiers see only their own bills, and their own profit — but
    // never the cost (his choice, 2026-11-23: the owner asks the
    // cashier to send the WhatsApp report with profit, so the cashier
    // must be able to see the profit too).
    if (req.user.role === 'cashier') {
      delete summary.cost_total;
    }
    const [sales] = await pool.query(
      `SELECT s.id, s.invoice_no, s.sale_date, s.total_amount, s.discount, s.net_total,
              c.name AS customer_name,
              u.full_name AS seller_name,
              (SELECT COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN s.total_amount > 0 THEN s.net_total / s.total_amount ELSE 0 END)), 0)
                 FROM stock_transactions sr
                 JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
                WHERE sr.branch_id = s.branch_id AND sr.type = 'sale_return' AND sr.reference_id = s.id AND sr.created_at >= ? AND sr.created_at < ?) AS refunded_total
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       LEFT JOIN users u ON u.id = s.created_by
       WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?${sellerId ? ' AND s.created_by = ?' : ''}
       ORDER BY s.sale_date ASC`,
      sellerId ? [date, end, branchId, date, end, sellerId] : [date, end, branchId, date, end]
    );
    return res.json({ status: 'ok', date, summary, sales });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/whatsapp-summary?date=YYYY-MM-DD — the day's full
// figures for the WhatsApp report to the owners: branch-wide sales,
// purchases and cash, plus the day-close state and the branch name.
//
// A cashier sends ONLY their own day (his choice, 2026-11-23): their
// own sales, their own cash, and no purchases — the branch-wide figures
// are the admin's and pharmacist's to send. The branch ALWAYS comes
// from the login token — this route never accepts branch_id, so a user
// can only ever send their own branch's day.
router.get('/whatsapp-summary', authRequired, async (req, res) => {
  const date = req.query.date === undefined ? fmtDate(new Date()) : String(req.query.date);
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  const end = nextDayString(date);
  try {
    const branchId = req.user.branch_id;
    const sellerId = req.user.role === 'cashier' ? req.user.sub : null;
    const summary = await summaryForRange(branchId, date, end, sellerId);
    const suppliers = sellerId ? [] : await purchasesForRange(branchId, date, end);
    const cash = await cashForDay(branchId, date, end, sellerId);
    let closed = false;
    try {
      const [rows] = await pool.query(
        'SELECT 1 FROM day_closes WHERE branch_id = ? AND close_date = ? LIMIT 1',
        [branchId, date]
      );
      closed = rows.length > 0;
    } catch (err) {
      if (!isMissingDayCloseTable(err)) throw err;
      closed = false;
    }
    const [[branchRow]] = await pool.query('SELECT name FROM branches WHERE id = ? LIMIT 1', [branchId]);
    return res.json({
      status: 'ok',
      date,
      branch_name: branchRow ? branchRow.name : '',
      summary,
      purchases: {
        bills: suppliers.reduce((a, r) => a + Number(r.bills || 0), 0),
        net: suppliers.reduce((a, r) => a + Number(r.net || 0), 0),
      },
      cash,
      closed,
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/central?date=YYYY-MM-DD — Main Branch admin only.
// The central dashboard: one day's summary per branch, plus totals,
// plus whether each branch closed its day. A child branch never sees
// another branch's figures. With a single branch this returns one row;
// the dashboard only shows the panel when more than one branch exists,
// so single-pharmacy use looks exactly as before.
router.get('/central', authRequired, requireMainAdmin, async (req, res) => {
  const date = req.query.date === undefined ? fmtDate(new Date()) : String(req.query.date);
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const end = `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
  try {
    const [branches] = await pool.query(
      'SELECT id, name FROM branches WHERE is_deleted = 0 ORDER BY created_at'
    );
    const rows = [];
    const totals = {
      sales_count: 0,
      items_sold: 0,
      revenue: 0,
      discount_total: 0,
      cost_total: 0,
      profit: 0,
      returns_total: 0,
      returned_items: 0,
      writeoff_total: 0,
    };
    for (const b of branches) {
      const summary = await summaryForRange(b.id, date, end);
      const closed = await isDayClosed(pool, b.id, date);
      rows.push({ id: b.id, name: b.name, closed, summary });
      totals.sales_count += summary.sales_count;
      totals.items_sold += summary.items_sold;
      totals.revenue += summary.revenue;
      totals.discount_total += summary.discount_total;
      totals.cost_total += summary.cost_total;
      totals.profit += summary.profit;
      totals.returns_total += summary.returns_total;
      totals.returned_items += summary.returned_items;
      totals.writeoff_total += summary.writeoff_total || 0;
    }
    for (const k of ['revenue', 'discount_total', 'cost_total', 'profit', 'returns_total', 'writeoff_total']) {
      totals[k] = round2(totals[k]);
    }
    return res.json({ status: 'ok', date, branches: rows, totals });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// Per-day rows for a range (monthly view, weekly view, Excel export):
// sales by day with that day's returns netted off, oldest first.
async function dayBreakdown(branchId, start, end) {
    const [days] = await pool.query(
      `SELECT DATE_FORMAT(s.sale_date, '%Y-%m-%d') AS day,
              COUNT(*) AS sales_count,
              COALESCE(SUM(s.net_total), 0) AS revenue,
              COALESCE(SUM(si.cost), 0) AS cost_total
       FROM sales s
       LEFT JOIN (
         SELECT sale_id, SUM(quantity * cost_price) AS cost
         FROM sale_items GROUP BY sale_id
       ) si ON si.sale_id = s.id
       WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?
       GROUP BY DATE_FORMAT(s.sale_date, '%Y-%m-%d')
       ORDER BY day ASC`,
      [branchId, start, end]
    );
    const [retDays] = await pool.query(
      `SELECT DATE_FORMAT(sr.created_at, '%Y-%m-%d') AS day,
              COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value,
              COALESCE(SUM(sr.quantity_change * si.cost_price), 0) AS cost
       FROM stock_transactions sr
       JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
       JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
       WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ?
       GROUP BY DATE_FORMAT(sr.created_at, '%Y-%m-%d')`,
      [branchId, start, end]
    );
    const retByDay = new Map(
      retDays.map((r) => [String(r.day), { value: Number(r.value), cost: Number(r.cost) }])
    );
    const byDayMap = new Map();
    for (const d of days) {
      const key = String(d.day);
      const ret = retByDay.get(key) || { value: 0, cost: 0 };
      byDayMap.set(key, {
        day: d.day,
        sales_count: Number(d.sales_count),
        revenue: round2(Number(d.revenue) - ret.value),
        cost_total: round2(Number(d.cost_total || 0) - ret.cost),
      });
      retByDay.delete(key);
    }
    // A day can have returns but no sales — it still belongs in the table.
    for (const [key, ret] of retByDay) {
      byDayMap.set(key, { day: key, sales_count: 0, revenue: round2(-ret.value), cost_total: round2(-ret.cost) });
    }
    const byDay = [...byDayMap.values()]
      .sort((a, b) => String(a.day).localeCompare(String(b.day)))
      .map((d) => ({ ...d, profit: round2(d.revenue - d.cost_total) }));
  return byDay;
}

// GET /api/reports/monthly?year=YYYY&month=M  (month 1-12)
router.get('/monthly', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const now = new Date();
  const year = req.query.year === undefined ? now.getFullYear() : Number(req.query.year);
  const month = req.query.month === undefined ? now.getMonth() + 1 : Number(req.query.month);
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    return res.status(400).json({ status: 'error', message: 'Give a valid year and month (1-12)' });
  }
  const start = `${year}-${pad(month)}-01`;
  const end = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const summary = await summaryForRange(branchId, start, end);
    const byDay = await dayBreakdown(branchId, start, end);
    // Previous-month comparison: the month before this one, same summary
    // shape, so the page can show this month against last month.
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prevStart = `${prevYear}-${pad(prevMonth)}-01`;
    const previous = await summaryForRange(branchId, prevStart, start);
    const previousLabel = `${prevYear}-${pad(prevMonth)}`;
    return res.json({ status: 'ok', year, month, summary, previous, previousLabel, days: byDay });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/weekly?date=YYYY-MM-DD — the 7 days starting at
// `date` (Saturday–Friday). The week still starts on Saturday, but
// Friday is now included: the pharmacy is sometimes open on Friday and
// sells, so a Friday's sales belong to its week. The client defaults
// the date to the most recent Saturday, but any start day can be picked.
router.get('/weekly', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const date = req.query.date === undefined ? fmtDate(new Date()) : String(req.query.date);
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  // The week starts on Saturday — any other start day is refused.
  const startDt = new Date(`${date}T00:00:00Z`);
  if (startDt.getUTCDay() !== 6) {
    return res.status(400).json({ status: 'error', message: 'Weekly report starts on Saturday' });
  }
  const endDt = new Date(`${date}T00:00:00Z`);
  endDt.setUTCDate(endDt.getUTCDate() + 7);
  const end = `${endDt.getUTCFullYear()}-${pad(endDt.getUTCMonth() + 1)}-${pad(endDt.getUTCDate())}`;
  // The response names the week's last day (Friday, start+6); the
  // queries use the exclusive bound (next Saturday, start+7) above.
  const endInclusiveDt = new Date(`${date}T00:00:00Z`);
  endInclusiveDt.setUTCDate(endInclusiveDt.getUTCDate() + 6);
  const endInclusive = `${endInclusiveDt.getUTCFullYear()}-${pad(endInclusiveDt.getUTCMonth() + 1)}-${pad(endInclusiveDt.getUTCDate())}`;
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const summary = await summaryForRange(branchId, date, end);
    const byDay = await dayBreakdown(branchId, date, end);
    return res.json({ status: 'ok', start: date, end: endInclusive, summary, days: byDay });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/range?from=YYYY-MM-DD&to=YYYY-MM-DD — any period the
// user picks (both days included), at most a year.
router.get('/range', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const r = rangeFor(req.query.from, req.query.to);
  if (!r) {
    return res.status(400).json({ status: 'error', message: 'Give a valid from/to range (from before to, at most 1 year)' });
  }
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const summary = await summaryForRange(branchId, r.start, r.end);
    const byDay = await dayBreakdown(branchId, r.start, r.end);
    return res.json({ status: 'ok', start: r.from, end: r.to, summary, days: byDay });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/yearly?year=YYYY
router.get('/yearly', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const now = new Date();
  const year = req.query.year === undefined ? now.getFullYear() : Number(req.query.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return res.status(400).json({ status: 'error', message: 'Give a valid year' });
  }
  const start = `${year}-01-01`;
  const end = `${year + 1}-01-01`;
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const summary = await summaryForRange(branchId, start, end);
    const [months] = await pool.query(
      `SELECT MONTH(s.sale_date) AS month,
              COUNT(*) AS sales_count,
              COALESCE(SUM(s.net_total), 0) AS revenue,
              COALESCE(SUM(si.cost), 0) AS cost_total
       FROM sales s
       LEFT JOIN (
         SELECT sale_id, SUM(quantity * cost_price) AS cost
         FROM sale_items GROUP BY sale_id
       ) si ON si.sale_id = s.id
       WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?
       GROUP BY MONTH(s.sale_date)
       ORDER BY month ASC`,
      [branchId, start, end]
    );
    const [retMonths] = await pool.query(
      `SELECT MONTH(sr.created_at) AS month,
              COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value,
              COALESCE(SUM(sr.quantity_change * si.cost_price), 0) AS cost
       FROM stock_transactions sr
       JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
       JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
       WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ?
       GROUP BY MONTH(sr.created_at)`,
      [branchId, start, end]
    );
    const retByMonth = new Map(
      retMonths.map((r) => [Number(r.month), { value: Number(r.value), cost: Number(r.cost) }])
    );
    const byMonthMap = new Map();
    for (const m of months) {
      const key = Number(m.month);
      const ret = retByMonth.get(key) || { value: 0, cost: 0 };
      byMonthMap.set(key, {
        month: key,
        sales_count: Number(m.sales_count),
        revenue: round2(Number(m.revenue) - ret.value),
        cost_total: round2(Number(m.cost_total || 0) - ret.cost),
      });
      retByMonth.delete(key);
    }
    for (const [key, ret] of retByMonth) {
      byMonthMap.set(key, { month: key, sales_count: 0, revenue: round2(-ret.value), cost_total: round2(-ret.cost) });
    }
    const byMonth = [...byMonthMap.values()]
      .sort((a, b) => a.month - b.month)
      .map((m) => ({ ...m, profit: round2(m.revenue - m.cost_total) }));
    return res.json({ status: 'ok', year, summary, months: byMonth });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// Resolve a report period + query params to { start, end } (end
// exclusive), or null when the params are invalid. Shared by the
// per-period breakdown endpoints below (medicines, purchases).
function periodRange(period, query) {
  if (period === 'range') {
    const r = rangeFor(query.from, query.to);
    return r ? { start: r.start, end: r.end } : null;
  }
  if (period === 'daily' || period === 'weekly') {
    const date = query.date === undefined ? fmtDate(new Date()) : String(query.date);
    if (!isValidDateString(date)) return null;
    // The week starts on Saturday. Friday is included in the week
    // (the pharmacy is sometimes open and sells on Friday), so the
    // exclusive end is the next Saturday, start+7.
    if (period === 'weekly' && new Date(`${date}T00:00:00Z`).getUTCDay() !== 6) return null;
    const endDt = new Date(`${date}T00:00:00Z`);
    endDt.setUTCDate(endDt.getUTCDate() + (period === 'weekly' ? 7 : 1));
    return { start: date, end: `${endDt.getUTCFullYear()}-${pad(endDt.getUTCMonth() + 1)}-${pad(endDt.getUTCDate())}` };
  }
  if (period === 'monthly') {
    const now = new Date();
    const year = query.year === undefined ? now.getFullYear() : Number(query.year);
    const month = query.month === undefined ? now.getMonth() + 1 : Number(query.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) return null;
    return { start: `${year}-${pad(month)}-01`, end: month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01` };
  }
  const now = new Date();
  const year = query.year === undefined ? now.getFullYear() : Number(query.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
  return { start: `${year}-01-01`, end: `${year + 1}-01-01` };
}

// Purchases per supplier for a range: how much was bought, how much was
// sent back (valued at the return's unit_price, counted on the return
// day), and how much was paid — the paid_amount of the period's
// purchases plus any later supplier payments made in the period.
async function purchasesForRange(branchId, start, end) {
  const [bought] = await pool.query(
    `SELECT p.supplier_id AS sid, s.name AS name,
            COUNT(*) AS bills,
            COALESCE(SUM(p.total_amount), 0) AS bought,
            COALESCE(SUM(p.paid_amount), 0) AS paid_at_purchase
     FROM purchases p
     LEFT JOIN suppliers s ON s.id = p.supplier_id
     WHERE p.branch_id = ? AND p.is_deleted = 0 AND p.approval_status = 'approved' AND (p.notes IS NULL OR p.notes NOT IN ('Opening stock', 'Add Stock')) AND p.purchase_date >= ? AND p.purchase_date < ?
     GROUP BY p.supplier_id, s.name`,
    [branchId, start, end]
  );
  const [rets] = await pool.query(
    `SELECT p.supplier_id AS sid,
            COALESCE(SUM(pr.quantity * pr.unit_price), 0) AS value
     FROM purchase_returns pr
     JOIN purchases p ON p.id = pr.purchase_id
     WHERE pr.branch_id = ? AND pr.is_deleted = 0 AND p.is_deleted = 0 AND p.approval_status = 'approved' AND pr.created_at >= ? AND pr.created_at < ?
     GROUP BY p.supplier_id`,
    [branchId, start, end]
  );
  const [pays] = await pool.query(
    `SELECT supplier_id AS sid, COALESCE(SUM(amount), 0) AS paid
     FROM supplier_payments
     WHERE branch_id = ? AND is_deleted = 0 AND created_at >= ? AND created_at < ?
     GROUP BY supplier_id`,
    [branchId, start, end]
  );
  const bySupplier = new Map();
  const key = (sid) => (sid === null || sid === undefined ? '' : String(sid));
  for (const r of bought) {
    bySupplier.set(key(r.sid), {
      id: r.sid || null,
      name: r.name || '—',
      bills: Number(r.bills),
      bought: Number(r.bought),
      returned: 0,
      paid: Number(r.paid_at_purchase),
    });
  }
  for (const r of rets) {
    const row = bySupplier.get(key(r.sid)) || { id: r.sid || null, name: '—', bills: 0, bought: 0, returned: 0, paid: 0 };
    row.returned = Number(r.value);
    bySupplier.set(key(r.sid), row);
  }
  for (const r of pays) {
    const row = bySupplier.get(key(r.sid)) || { id: r.sid || null, name: '—', bills: 0, bought: 0, returned: 0, paid: 0 };
    row.paid += Number(r.paid);
    bySupplier.set(key(r.sid), row);
  }
  // A supplier paid for an old bill (or sent goods back) in this period
  // but bought nothing: their name comes from the suppliers table, not '—'.
  const missing = [...bySupplier.values()].filter((r) => r.name === '—' && r.id);
  if (missing.length > 0) {
    const [names] = await pool.query(
      `SELECT id, name FROM suppliers WHERE branch_id = ? AND id IN (${missing.map(() => '?').join(',')})`,
      [branchId, ...missing.map((r) => r.id)]
    );
    const nameById = new Map(names.map((n) => [String(n.id), n.name]));
    for (const r of missing) r.name = nameById.get(String(r.id)) || '—';
  }
  const out = [...bySupplier.values()].map((r) => ({
    ...r,
    bought: round2(r.bought),
    returned: round2(r.returned),
    paid: round2(r.paid),
    net: round2(r.bought - r.returned),
  }));
  out.sort((a, b) => b.bought - a.bought);
  return out;
}

// GET /api/reports/medicines?period=daily|weekly|monthly|yearly|range&date=&year=&month=&from=&to=
// Top medicines (by profit) for the same period the Reports page is showing.
router.get('/medicines', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const period = ['daily', 'weekly', 'monthly', 'yearly', 'range'].includes(String(req.query.period))
    ? String(req.query.period)
    : 'daily';
  const range = periodRange(period, req.query);
  if (!range) {
    return res.status(400).json({ status: 'error', message: 'Give valid period parameters' });
  }
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const medicines = await medicinesForRange(branchId, range.start, range.end);
    return res.json({ status: 'ok', period, start: range.start, end: range.end, medicines });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/purchases?period=… — purchases per supplier for the
// same period the Reports page is showing.
router.get('/purchases', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const period = ['daily', 'weekly', 'monthly', 'yearly', 'range'].includes(String(req.query.period))
    ? String(req.query.period)
    : 'daily';
  const range = periodRange(period, req.query);
  if (!range) {
    return res.status(400).json({ status: 'error', message: 'Give valid period parameters' });
  }
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const suppliers = await purchasesForRange(branchId, range.start, range.end);
    return res.json({ status: 'ok', period, start: range.start, end: range.end, suppliers });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/reports/export?period=daily|weekly|monthly|yearly&date=&year=&month=
// The same numbers the Reports page shows, as a real .xlsx download: a
// Summary sheet plus the period's detail rows (bills / days / months).
// exceljs is required lazily so a server without the package still runs —
// only this endpoint fails, and its message carries the install command.
// The breakdown merges below intentionally mirror /monthly and /yearly.
// GET /api/reports/stock-value — current shelf value (not period-based).
router.get('/stock-value', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    const branchId = resolved.branchId;
    const data = await stockValue(branchId);
    return res.json({ status: 'ok', totals: data.totals, medicines: data.medicines });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

router.get('/export', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  let ExcelJS;
  try {
    ExcelJS = require('exceljs');
  } catch (_) {
    return res.status(500).json({
      status: 'error',
      message: 'Excel export is not installed on the server — in the server folder run: npm install',
    });
  }

  let branchId;
  try {
    const resolved = await resolveReportBranch(req);
    if (resolved.error) {
      return res.status(400).json({ status: 'error', message: resolved.error });
    }
    branchId = resolved.branchId;
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
  const period = ['daily', 'weekly', 'monthly', 'yearly', 'range', 'stock'].includes(String(req.query.period))
    ? String(req.query.period)
    : 'daily';

  if (period === 'stock') {
    try {
      const data = await stockValue(branchId);
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Pharmacy System';
      wb.created = new Date();
      const ws = wb.addWorksheet('Summary');
      ws.columns = [{ width: 24 }, { width: 20 }];
      const title = ws.addRow(['Pharmacy report', 'Stock value']);
      title.font = { bold: true, size: 14 };
      ws.addRow([]);
      const pairs = [
        ['Total value (cost, AFN)', data.totals.cost_total, '#,##0.00'],
        ['Sale value (sellable, AFN)', data.totals.sale_value, '#,##0.00'],
        ['Expected profit (AFN)', data.totals.expected_profit, '#,##0.00'],
        ['Expiring within 90 days (cost, AFN)', data.totals.cost_expiring, '#,##0.00'],
        ['Expired on hand (cost, AFN)', data.totals.cost_expired, '#,##0.00'],
      ];
      for (const [name, value, fmt] of pairs) {
        const row = ws.addRow([name, value]);
        row.getCell(1).font = { bold: true };
        row.getCell(2).numFmt = fmt;
      }
      const sh = wb.addWorksheet('Stock');
      sh.addRow(['Medicine', 'Qty', 'Cost value (AFN)', 'Sale value (AFN)', 'Expected profit (AFN)']);
      for (const m of data.medicines) {
        sh.addRow([m.name, m.quantity, m.cost_total, m.sale_value, m.expected_profit]);
      }
      for (const col of [3, 4, 5]) sh.getColumn(col).numFmt = '#,##0.00';
      sh.getRow(1).font = { bold: true };
      sh.views = [{ state: 'frozen', ySplit: 1 }];
      const buffer = await wb.xlsx.writeBuffer();
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="pharmacy-stock-value.xlsx"');
      return res.send(buffer);
    } catch (err) {
      return res.status(500).json({ status: 'error', message: err.code || err.message });
    }
  }

  let start;
  let end;
  let label;
  let filename;
  if (period === 'daily') {
    const date = req.query.date === undefined ? fmtDate(new Date()) : String(req.query.date);
    if (!isValidDateString(date)) {
      return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
    }
    const next = new Date(`${date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    end = `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
    start = date;
    label = `Daily — ${date}`;
    filename = `pharmacy-report-daily-${date}.xlsx`;
  } else if (period === 'weekly') {
    const date = req.query.date === undefined ? fmtDate(new Date()) : String(req.query.date);
    if (!isValidDateString(date)) {
      return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
    }
    // The week starts on Saturday — any other start day is refused.
    const startDt = new Date(`${date}T00:00:00Z`);
    if (startDt.getUTCDay() !== 6) {
      return res.status(400).json({ status: 'error', message: 'Weekly report starts on Saturday' });
    }
    // The exclusive end is the next Saturday, start+7, so Friday's sales
    // are included; the label names the week's last day (Friday, start+6).
    const endDt = new Date(`${date}T00:00:00Z`);
    endDt.setUTCDate(endDt.getUTCDate() + 7);
    end = `${endDt.getUTCFullYear()}-${pad(endDt.getUTCMonth() + 1)}-${pad(endDt.getUTCDate())}`;
    const lastDt = new Date(`${date}T00:00:00Z`);
    lastDt.setUTCDate(lastDt.getUTCDate() + 6);
    const last = `${lastDt.getUTCFullYear()}-${pad(lastDt.getUTCMonth() + 1)}-${pad(lastDt.getUTCDate())}`;
    start = date;
    label = `Weekly — ${date} to ${last}`;
    filename = `pharmacy-report-weekly-${date}.xlsx`;
  } else if (period === 'range') {
    const r = rangeFor(req.query.from, req.query.to);
    if (!r) {
      return res.status(400).json({ status: 'error', message: 'Give a valid from/to range (from before to, at most 1 year)' });
    }
    start = r.start;
    end = r.end;
    label = `Range — ${r.from} to ${r.to}`;
    filename = `pharmacy-report-range-${r.from}-${r.to}.xlsx`;
  } else if (period === 'monthly') {
    const now = new Date();
    const year = req.query.year === undefined ? now.getFullYear() : Number(req.query.year);
    const month = req.query.month === undefined ? now.getMonth() + 1 : Number(req.query.month);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ status: 'error', message: 'Give a valid year and month (1-12)' });
    }
    start = `${year}-${pad(month)}-01`;
    end = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
    label = `Monthly — ${year}-${pad(month)}`;
    filename = `pharmacy-report-monthly-${year}-${pad(month)}.xlsx`;
  } else {
    const now = new Date();
    const year = req.query.year === undefined ? now.getFullYear() : Number(req.query.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ status: 'error', message: 'Give a valid year' });
    }
    start = `${year}-01-01`;
    end = `${year + 1}-01-01`;
    label = `Yearly — ${year}`;
    filename = `pharmacy-report-yearly-${year}.xlsx`;
  }

  try {
    const summary = await summaryForRange(branchId, start, end);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'Pharmacy System';
    wb.created = new Date();

    const ws = wb.addWorksheet('Summary');
    ws.columns = [{ width: 24 }, { width: 20 }];
    const title = ws.addRow(['Pharmacy report', label]);
    title.font = { bold: true, size: 14 };
    ws.addRow([]);
    const pairs = [
      ['Bills', summary.sales_count, '#,##0'],
      ['Items sold', summary.items_sold, '#,##0'],
      ['Revenue (AFN)', summary.revenue, '#,##0.00'],
      ['Cost (AFN)', summary.cost_total, '#,##0.00'],
      ['Profit (AFN)', summary.profit, '#,##0.00'],
      ['Profit margin %', summary.revenue !== 0 ? Math.round((summary.profit / summary.revenue) * 1000) / 10 : 0, '#,##0.0'],
      ['Returns (AFN)', summary.returns_total, '#,##0.00'],
      ['Returned items', summary.returned_items, '#,##0'],
      ['Discount (AFN)', summary.discount_total, '#,##0.00'],
    ];
    for (const [name, value, fmt] of pairs) {
      const row = ws.addRow([name, value]);
      row.getCell(1).font = { bold: true };
      row.getCell(2).numFmt = fmt;
    }

    // Monthly exports carry the previous month's figures too, so the
    // spreadsheet shows the same comparison as the screen.
    if (period === 'monthly') {
      const [sy, sm] = start.split('-').map(Number);
      const pm = sm === 1 ? 12 : sm - 1;
      const py = sm === 1 ? sy - 1 : sy;
      const prevStart = `${py}-${pad(pm)}-01`;
      const previous = await summaryForRange(branchId, prevStart, start);
      ws.addRow([]);
      const prevTitle = ws.addRow([`Previous month — ${py}-${pad(pm)}`, '']);
      prevTitle.font = { bold: true, size: 12 };
      const prevPairs = [
        ['Bills', previous.sales_count, '#,##0'],
        ['Items sold', previous.items_sold, '#,##0'],
        ['Revenue (AFN)', previous.revenue, '#,##0.00'],
        ['Cost (AFN)', previous.cost_total, '#,##0.00'],
        ['Profit (AFN)', previous.profit, '#,##0.00'],
      ];
      for (const [name, value, fmt] of prevPairs) {
        const row = ws.addRow([name, value]);
        row.getCell(1).font = { bold: true };
        row.getCell(2).numFmt = fmt;
      }
    }

    const styleHeader = (sheet) => {
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
    };

    if (period === 'daily') {
      const [sales] = await pool.query(
        `SELECT s.invoice_no, s.sale_date, s.total_amount, s.discount, s.net_total,
                c.name AS customer_name,
                COALESCE((
                  SELECT SUM(sr.quantity_change * si.unit_price * (CASE WHEN s2.total_amount > 0 THEN s2.net_total / s2.total_amount ELSE 0 END))
                  FROM stock_transactions sr
                  JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
                  JOIN sales s2 ON s2.id = sr.reference_id
                  WHERE sr.type = 'sale_return' AND sr.reference_id = s.id AND sr.created_at >= ? AND sr.created_at < ?
                ), 0) AS refunded_total
         FROM sales s
         LEFT JOIN customers c ON c.id = s.customer_id
         WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?
         ORDER BY s.sale_date ASC`,
        [start, end, branchId, start, end]
      );
      const sh = wb.addWorksheet('Bills');
      sh.columns = [
        { width: 16 }, { width: 20 }, { width: 22 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 16 },
      ];
      sh.addRow(['Invoice', 'Date', 'Customer', 'Total (AFN)', 'Discount (AFN)', 'Net (AFN)', 'Refunded (AFN)', 'Net after returns (AFN)']);
      for (const s of sales) {
        sh.addRow([
          s.invoice_no,
          new Date(s.sale_date),
          s.customer_name || 'Walk-in customer',
          Number(s.total_amount),
          Number(s.discount),
          Number(s.net_total),
          Number(s.refunded_total),
          Number(s.net_total) - Number(s.refunded_total),
        ]);
      }
      // The Summary sheet nets ALL of today's returns, including returns
      // of bills sold on earlier days — but the rows above list only
      // today's bills. Without this row the Bills sheet sums short of
      // Summary revenue whenever an earlier bill is returned today.
      const [earlierRets] = await pool.query(
        `SELECT COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value
         FROM stock_transactions sr
         JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
         JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
         WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ? AND sv.sale_date < ?`,
        [branchId, start, end, start]
      );
      const earlierReturns = round2(Number(earlierRets[0].value));
      if (earlierReturns !== 0) {
        sh.addRow(['Returns of earlier bills', new Date(start), '', 0, 0, 0, earlierReturns, -earlierReturns]);
      }
      sh.getColumn(2).numFmt = 'yyyy-mm-dd hh:mm';
      for (const col of [4, 5, 6, 7, 8]) sh.getColumn(col).numFmt = '#,##0.00';
      styleHeader(sh);
    } else if (period === 'monthly' || period === 'weekly' || period === 'range') {
      const byDay = await dayBreakdown(branchId, start, end);
      const sh = wb.addWorksheet('Days');
      sh.columns = [{ width: 14 }, { width: 10 }, { width: 16 }, { width: 16 }, { width: 16 }];
      sh.addRow(['Date', 'Bills', 'Revenue (AFN)', 'Cost (AFN)', 'Profit (AFN)']);
      for (const d of byDay) {
        sh.addRow([String(d.day), d.sales_count, d.revenue, d.cost_total, d.revenue - d.cost_total]);
      }
      for (const col of [3, 4, 5]) sh.getColumn(col).numFmt = '#,##0.00';
      styleHeader(sh);
    } else {
      const [months] = await pool.query(
        `SELECT MONTH(s.sale_date) AS month,
                COUNT(*) AS sales_count,
                COALESCE(SUM(s.net_total), 0) AS revenue,
                COALESCE(SUM(si.cost), 0) AS cost_total
         FROM sales s
         LEFT JOIN (
           SELECT sale_id, SUM(quantity * cost_price) AS cost
           FROM sale_items GROUP BY sale_id
         ) si ON si.sale_id = s.id
         WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?
         GROUP BY MONTH(s.sale_date)
         ORDER BY month ASC`,
        [branchId, start, end]
      );
      const [retMonths] = await pool.query(
        `SELECT MONTH(sr.created_at) AS month,
                COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value,
                COALESCE(SUM(sr.quantity_change * si.cost_price), 0) AS cost
         FROM stock_transactions sr
         JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
         JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
         WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ?
         GROUP BY MONTH(sr.created_at)`,
        [branchId, start, end]
      );
      const retByMonth = new Map(retMonths.map((r) => [Number(r.month), { value: Number(r.value), cost: Number(r.cost) }]));
      const byMonthMap = new Map();
      for (const m of months) {
        const key = Number(m.month);
        const ret = retByMonth.get(key) || { value: 0, cost: 0 };
        byMonthMap.set(key, {
          month: key,
          sales_count: Number(m.sales_count),
          revenue: round2(Number(m.revenue) - ret.value),
          cost_total: round2(Number(m.cost_total || 0) - ret.cost),
        });
        retByMonth.delete(key);
      }
      for (const [key, ret] of retByMonth) {
        byMonthMap.set(key, { month: key, sales_count: 0, revenue: round2(-ret.value), cost_total: round2(-ret.cost) });
      }
      const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      const byMonth = [...byMonthMap.values()].sort((a, b) => a.month - b.month);
      const sh = wb.addWorksheet('Months');
      sh.columns = [{ width: 14 }, { width: 10 }, { width: 16 }, { width: 16 }, { width: 16 }];
      sh.addRow(['Month', 'Bills', 'Revenue (AFN)', 'Cost (AFN)', 'Profit (AFN)']);
      for (const m of byMonth) {
        sh.addRow([monthNames[m.month - 1] || m.month, m.sales_count, m.revenue, m.cost_total, m.revenue - m.cost_total]);
      }
      for (const col of [3, 4, 5]) sh.getColumn(col).numFmt = '#,##0.00';
      styleHeader(sh);
    }

    const medRows = await medicinesForRange(branchId, start, end);
    if (medRows.length) {
      const ms = wb.addWorksheet('Medicines');
      ms.addRow(['Medicine', 'Qty', 'Revenue (AFN)', 'Cost (AFN)', 'Profit (AFN)']);
      for (const m of medRows) {
        ms.addRow([m.name, m.quantity, m.revenue, m.cost_total, m.profit]);
      }
      for (const col of [3, 4, 5]) ms.getColumn(col).numFmt = '#,##0.00';
      styleHeader(ms);
    }

    const purchRows = await purchasesForRange(branchId, start, end);
    if (purchRows.length) {
      const ps = wb.addWorksheet('Purchases');
      ps.addRow(['Supplier', 'Bills', 'Bought (AFN)', 'Returned (AFN)', 'Net (AFN)', 'Paid (AFN)']);
      for (const r of purchRows) {
        ps.addRow([r.name, r.bills, r.bought, r.returned, r.net, r.paid]);
      }
      for (const col of [3, 4, 5, 6]) ps.getColumn(col).numFmt = '#,##0.00';
      styleHeader(ps);
    }

    const buffer = await wb.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(Buffer.from(buffer));
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// ------------------------------------------------------------------
// Day Close — the end-of-day reconciliation check and the lock that
// freezes a day's report. Closing is admin/pharmacist; reopening is
// admin only. The audit log records every close and reopen.
// ------------------------------------------------------------------

// Cash that should be in the drawer for one day [start, end):
//   + paid at the till (sales.paid_amount; NULL = paid in full)
//   + later customer payments recorded that day
//   − refunds paid out that day (returns, valued at sale prices)
//   − paid to suppliers that day (paid at purchase + later payments)
// Money that came in on the sale day stays on the sale day, even if the
// bill is voided later: the till and customer-payments queries below do
// NOT filter voided bills. The cash handed back on the void day does
// count (see below), capped at what was actually paid for the bill.
async function cashForDay(branchId, start, end, sellerId = null) {
  // A seller-scoped day is one user's own cash: their own till, the
  // payments they personally collected, refunds on their own bills,
  // and no supplier money (a cashier never pays suppliers).
  const [till] = await pool.query(
    `SELECT COALESCE(SUM(COALESCE(s.paid_amount, s.net_total)), 0) AS v
     FROM sales s
     WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.sale_date >= ? AND s.sale_date < ?${sellerId ? ' AND s.created_by = ?' : ''}`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  const [cust] = await pool.query(
    `SELECT COALESCE(SUM(sp.amount), 0) AS v
     FROM sale_payments sp
     JOIN sales s ON s.id = sp.sale_id
     WHERE sp.branch_id = ? AND sp.is_deleted = 0 AND sp.created_at >= ? AND sp.created_at < ?${sellerId ? ' AND sp.created_by = ?' : ''}`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  // Refunds are cash out of the drawer, so a return can hand back at most
  // what the customer actually paid for that bill: a return on an unpaid
  // (or partly paid) credit bill only cancels debt. Each return is capped
  // by the payments made up to that return's own timestamp (paid at the
  // till — NULL paid_amount counts as paid in full — plus later payments
  // made by then, capped at the bill's net), and the cap is cumulative:
  // returns are replayed oldest-first per bill, so refunds already
  // counted on earlier days consume the same paid money and one bill can
  // never hand back more than was paid for it in total.
  const [dayRets] = await pool.query(
    `SELECT sr.reference_id AS sale_id,
            COALESCE(SUM(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END)), 0) AS value
     FROM stock_transactions sr
     JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
     JOIN sales sv ON sv.id = sr.reference_id AND sv.voided_at IS NULL
     WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at >= ? AND sr.created_at < ?${sellerId ? ' AND sv.created_by = ?' : ''}
     GROUP BY sr.reference_id`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  // A void hands the bill's paid money back on the void day: what was
  // actually paid by the moment of the void, capped at the bill's net —
  // a voided unpaid bill hands back nothing — less anything already
  // refunded for that bill before the void happened (including a return
  // made earlier on the void day itself), so one bill can never hand
  // back more than was paid for it in total.
  const [voidBills] = await pool.query(
    `SELECT s.id AS sale_id, s.voided_at AS voided_at
     FROM sales s
     WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at >= ? AND s.voided_at < ?${sellerId ? ' AND s.created_by = ?' : ''}`,
    sellerId ? [branchId, start, end, sellerId] : [branchId, start, end]
  );
  const refundSaleIds = [...new Set([...dayRets.map((r) => r.sale_id), ...voidBills.map((r) => r.sale_id)])];
  const paidBySale = new Map();
  const retsBySale = new Map();
  const paysBySale = new Map();
  const voidAtBySale = new Map(voidBills.map((v) => [String(v.sale_id), new Date(v.voided_at)]));
  if (refundSaleIds.length > 0) {
    const [paidRows] = await pool.query(
      `SELECT s.id AS sale_id, s.net_total AS net_total,
              COALESCE(s.paid_amount, s.net_total) AS paid_at_sale
       FROM sales s WHERE s.id IN (${refundSaleIds.map(() => '?').join(',')})`,
      refundSaleIds
    );
    for (const r of paidRows) paidBySale.set(String(r.sale_id), r);
    // Every return of these bills up to the end of the day, one row per
    // ledger row in time order, so the cumulative cap can be replayed.
    // (No voided filter here: a voided bill's returns count towards
    // what was already handed back before its void.)
    const [retRows] = await pool.query(
      `SELECT sr.reference_id AS sale_id, sr.created_at AS created_at,
              COALESCE(sr.quantity_change * si.unit_price * (CASE WHEN sv.total_amount > 0 THEN sv.net_total / sv.total_amount ELSE 0 END), 0) AS value
       FROM stock_transactions sr
       JOIN sale_items si ON si.sale_id = sr.reference_id AND si.batch_id = sr.batch_id
       JOIN sales sv ON sv.id = sr.reference_id
       WHERE sr.branch_id = ? AND sr.type = 'sale_return' AND sr.created_at < ?
         AND sr.reference_id IN (${refundSaleIds.map(() => '?').join(',')})
       ORDER BY sr.created_at ASC`,
      [branchId, end, ...refundSaleIds]
    );
    for (const r of retRows) {
      const key = String(r.sale_id);
      if (!retsBySale.has(key)) retsBySale.set(key, []);
      retsBySale.get(key).push({ ts: new Date(r.created_at), value: Number(r.value) });
    }
    const [payRows] = await pool.query(
      `SELECT sale_id, amount, created_at FROM sale_payments
       WHERE sale_id IN (${refundSaleIds.map(() => '?').join(',')}) AND is_deleted = 0
       ORDER BY created_at ASC`,
      refundSaleIds
    );
    for (const r of payRows) {
      const key = String(r.sale_id);
      if (!paysBySale.has(key)) paysBySale.set(key, []);
      paysBySale.get(key).push({ ts: new Date(r.created_at), amount: Number(r.amount) });
    }
  }
  // What one bill can hand back, at most, as of one moment: paid at the
  // till plus later payments made by then, never more than the bill's net.
  const paidCapAt = (row, ts) => {
    const later = (paysBySale.get(String(row.sale_id)) || [])
      .filter((p) => p.ts <= ts)
      .reduce((a, p) => a + p.amount, 0);
    return Math.min(Number(row.net_total), round2(Number(row.paid_at_sale) + later));
  };
  const dayStart = new Date(`${start}T00:00:00`);
  const dayEnd = new Date(`${end}T00:00:00`);
  let refunds = 0;
  for (const saleId of refundSaleIds) {
    const key = String(saleId);
    const paid = paidBySale.get(key);
    if (!paid) continue;
    const voidAt = voidAtBySale.get(key);
    let counted = 0;
    let cumReturnValue = 0;
    for (const ret of retsBySale.get(key) || []) {
      if (voidAt && ret.ts >= voidAt) break;
      cumReturnValue = round2(cumReturnValue + ret.value);
      const target = Math.max(0, round2(cumReturnValue - (Number(paid.net_total) - paidCapAt(paid, ret.ts))));
      const countedThis = Math.max(0, round2(target - counted));
      counted += countedThis;
      if (ret.ts >= dayStart && ret.ts < dayEnd) refunds += countedThis;
    }
    if (voidAt) {
      refunds += Math.max(0, round2(paidCapAt(paid, voidAt) - counted));
    }
  }
  // Waiting purchases are not in the books yet — their paid amounts
  // count only once the Main Branch accepts them.
  // Opening stock is not cash paid that day: the OPEN purchase created
  // with a medicine carries paid_amount = total but no money left the
  // drawer, so it is excluded from the supplier cash-out.
  // A seller-scoped day has no supplier money at all.
  const [sup1] = sellerId
    ? [[{ v: 0 }]]
    : await pool.query(
    `SELECT COALESCE(SUM(paid_amount), 0) AS v
     FROM purchases
     WHERE branch_id = ? AND is_deleted = 0 AND approval_status = 'approved' AND (notes IS NULL OR notes NOT IN ('Opening stock', 'Add Stock')) AND purchase_date >= ? AND purchase_date < ?`,
    [branchId, start, end]
  );
  const [sup2] = sellerId
    ? [[{ v: 0 }]]
    : await pool.query(
    `SELECT COALESCE(SUM(amount), 0) AS v
     FROM supplier_payments
     WHERE branch_id = ? AND is_deleted = 0 AND created_at >= ? AND created_at < ?`,
    [branchId, start, end]
  );
  const round = (n) => Math.round(n * 100) / 100;
  const tillCash = Number(till[0].v);
  const customerPayments = Number(cust[0].v);
  const supplierPaid = Number(sup1[0].v) + Number(sup2[0].v);
  return {
    till: round(tillCash),
    customerPayments: round(customerPayments),
    refunds: round(refunds),
    supplierPaid: round(supplierPaid),
    expected: round(tillCash + customerPayments - refunds - supplierPaid),
  };
}

// End-of-day reconciliation — the plan's formula (opening + purchases −
// sales = closing) checked two ways:
//  1. Sales: units sold on non-voided bills minus units returned must
//     equal the net units the ledger moved out for sales that day. A
//     voided bill nets to zero on both sides (its sale rows stay, its
//     void restocks everything), so voids cannot fake a mismatch.
//  2. Ledger: every batch's cached quantity_on_hand must equal the sum
//     of its ledger rows — the ledger is the whole history, so any
//     difference means a stock movement was lost or doubled. This one
//     is branch-wide, not day-scoped, because the ledger is cumulative.
// The day's ledger movements are reported alongside, for the record.
async function stockCheckForDay(branchId, start, end) {
  const [sold] = await pool.query(
    `SELECT COALESCE(SUM(si.quantity), 0) AS q
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id
     WHERE s.branch_id = ? AND s.is_deleted = 0 AND s.voided_at IS NULL AND s.sale_date >= ? AND s.sale_date < ?`,
    [branchId, start, end]
  );
  const ret = await returnsForRange(branchId, start, end);
  // The ledger must count exactly what `sold` and `returnsForRange`
  // count: a voided bill is not a sale, so neither its `sale` rows nor
  // its `sale_return` rows belong here — otherwise a bill voided on a
  // later day falsely fails this day's check (and its own sale day's).
  const [led] = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN st.type = 'sale' THEN -st.quantity_change ELSE 0 END), 0) AS out_qty,
            COALESCE(SUM(CASE WHEN st.type = 'sale_return' THEN st.quantity_change ELSE 0 END), 0) AS back_qty
     FROM stock_transactions st
     LEFT JOIN sales sv ON sv.id = st.reference_id AND st.type IN ('sale', 'sale_return')
     WHERE st.branch_id = ? AND st.created_at >= ? AND st.created_at < ?
       AND (sv.id IS NULL OR sv.voided_at IS NULL)`,
    [branchId, start, end]
  );
  const soldQty = Number(sold[0].q);
  const ledgerNet = Number(led[0].out_qty) - Number(led[0].back_qty);
  const [bad] = await pool.query(
    `SELECT b.id, m.name AS medicine_name, b.batch_no, b.quantity_on_hand,
            COALESCE(SUM(st.quantity_change), 0) AS ledger_qty
     FROM medicine_batches b
     JOIN medicines m ON m.id = b.medicine_id
     LEFT JOIN stock_transactions st ON st.batch_id = b.id
     WHERE b.branch_id = ? AND b.is_deleted = 0
     GROUP BY b.id, m.name, b.batch_no, b.quantity_on_hand
     HAVING b.quantity_on_hand <> COALESCE(SUM(st.quantity_change), 0)
     ORDER BY m.name, b.batch_no
     LIMIT 6`,
    [branchId]
  );
  const [move] = await pool.query(
    `SELECT type, COALESCE(SUM(quantity_change), 0) AS q
     FROM stock_transactions
     WHERE branch_id = ? AND created_at >= ? AND created_at < ?
     GROUP BY type`,
    [branchId, start, end]
  );
  const byType = new Map(move.map((r) => [r.type, Number(r.q)]));
  return {
    sales: { sold: soldQty, returned: ret.qty, ledgerNet, ok: soldQty - ret.qty === ledgerNet },
    ledger: {
      ok: bad.length === 0,
      mismatches: bad.map((r) => ({
        medicine_name: r.medicine_name,
        batch_no: r.batch_no,
        on_hand: Number(r.quantity_on_hand),
        ledger_qty: Number(r.ledger_qty),
      })),
    },
    movements: {
      purchased: byType.get('purchase') || 0,
      sold: -(byType.get('sale') || 0),
      saleReturned: byType.get('sale_return') || 0,
      purchaseReturned: -(byType.get('purchase_return') || 0),
      writtenOff: -(byType.get('expired') || 0),
      adjustments: byType.get('adjustment') || 0,
    },
  };
}

const DAY_CLOSE_MISSING_TABLE =
  'Day Close is not installed yet — run migration-day-close.sql, then restart the server';

// GET /api/reports/day-close?date=YYYY-MM-DD — the close state of one
// day plus its reconciliation figures (cash + stock check).
router.get('/day-close', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const date = req.query.date === undefined ? todayStr() : String(req.query.date);
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  try {
    const [rows] = await pool.query(
      `SELECT dc.closed_at, dc.expected_cash, dc.counted_cash,
              dc.difference, dc.note, u.full_name AS closed_by_name
       FROM day_closes dc
       LEFT JOIN users u ON u.id = dc.closed_by
       WHERE dc.branch_id = ? AND dc.close_date = ? LIMIT 1`,
      [req.user.branch_id, date]
    );
    const end = nextDayString(date);
    const cash = await cashForDay(req.user.branch_id, date, end);
    const stock = await stockCheckForDay(req.user.branch_id, date, end);
    const close = rows[0]
      ? {
          closed_at: rows[0].closed_at,
          expected_cash: Number(rows[0].expected_cash),
          counted_cash: Number(rows[0].counted_cash),
          difference: Number(rows[0].difference),
          note: rows[0].note,
          closed_by_name: rows[0].closed_by_name,
        }
      : null;
    return res.json({ status: 'ok', date, closed: !!rows[0], close, cash, stock });
  } catch (err) {
    if (isMissingDayCloseTable(err)) {
      return res.status(400).json({ status: 'error', message: DAY_CLOSE_MISSING_TABLE });
    }
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// POST /api/reports/day-close — close one day.
// Body: { date, counted_cash, note? }. The expected cash and stock check
// are recomputed at close time and snapshotted on the row, so the record
// shows what the closer saw. A failed stock check does NOT block the
// close — it is recorded and shown, and the day can be reopened.
router.post('/day-close', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const body = req.body || {};
  const date = String(body.date || '');
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  if (date > todayStr()) {
    return res.status(400).json({ status: 'error', message: 'Cannot close a future date' });
  }
  const counted = Number(body.counted_cash);
  if (!Number.isFinite(counted) || counted < 0) {
    return res.status(400).json({ status: 'error', message: 'counted_cash must be a number, 0 or more' });
  }
  const note = String(body.note || '').trim().slice(0, 255) || null;
  try {
    if (await isDayClosed(pool, req.user.branch_id, date)) {
      return res.status(400).json({ status: 'error', message: `Day ${date} is already closed` });
    }
    const end = nextDayString(date);
    const cash = await cashForDay(req.user.branch_id, date, end);
    const stock = await stockCheckForDay(req.user.branch_id, date, end);
    const difference = Math.round((counted - cash.expected) * 100) / 100;
    const id = uuidv4();
    await pool.query(
      'INSERT INTO day_closes (id, branch_id, close_date, closed_by, expected_cash, counted_cash, difference, note, stock_check) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, req.user.branch_id, date, req.user.sub, cash.expected, counted, difference, note, JSON.stringify(stock)]
    );
    auditLog(req, 'day.closed', 'day_closes', id, {
      summary: `Day ${date} closed: expected ${cash.expected} AFN, counted ${counted} AFN, difference ${difference} AFN`,
      date, expected_cash: cash.expected, counted_cash: counted, difference,
    });
    return res.status(201).json({ status: 'ok', date, expected_cash: cash.expected, counted_cash: counted, difference });
  } catch (err) {
    if (isMissingDayCloseTable(err)) {
      return res.status(400).json({ status: 'error', message: DAY_CLOSE_MISSING_TABLE });
    }
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ status: 'error', message: `Day ${date} is already closed` });
    }
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// POST /api/reports/day-close/reopen — admin only. The close row is
// removed; the audit log keeps the full history (day.closed +
// day.reopened), so reopening never erases the record.
router.post('/day-close/reopen', authRequired, requireRole('admin'), async (req, res) => {
  const date = String((req.body || {}).date || '');
  if (!isValidDateString(date)) {
    return res.status(400).json({ status: 'error', message: 'date must be YYYY-MM-DD' });
  }
  try {
    const [rows] = await pool.query(
      'SELECT id FROM day_closes WHERE branch_id = ? AND close_date = ? LIMIT 1',
      [req.user.branch_id, date]
    );
    if (rows.length === 0) {
      return res.status(404).json({ status: 'error', message: `Day ${date} is not closed` });
    }
    await pool.query('DELETE FROM day_closes WHERE id = ?', [rows[0].id]);
    auditLog(req, 'day.reopened', 'day_closes', rows[0].id, {
      summary: `Day ${date} reopened`,
      date,
    });
    return res.json({ status: 'ok', date });
  } catch (err) {
    if (isMissingDayCloseTable(err)) {
      return res.status(400).json({ status: 'error', message: DAY_CLOSE_MISSING_TABLE });
    }
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

module.exports = router;
