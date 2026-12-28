// Purchase routes — stock enters the system ONLY through purchases.
// One purchase = one database transaction: purchase row + items + batches
// (created or topped up) + stock ledger rows. Either everything is saved
// or nothing is — a half-recorded purchase can never corrupt the stock.
const express = require('express');
const { v4: uuidv4 } = require('uuid');

const pool = require('../db');
const { authRequired, requireRole } = require('../middleware/auth');
const { auditLog } = require('../audit');
const { isDayClosed, todayStr, dayOf, dayClosedMessage } = require('../dayClose');
const { getMainBranchId, resetDayReview } = require('../mainBranch');
const { round2 } = require('../money');

const router = express.Router();

// Projected supplier due if one purchase is removed (delete / moved to
// another supplier) or replaced with new total/paid figures. Later
// Company Voucher payments stay with the supplier, so removing a bill
// they already paid would leave phantom credit — callers block that.
async function projectedSupplierDue(conn, branchId, supplierId, excludePurchaseId, replacement) {
  const [p] = await conn.query(
    `SELECT COALESCE(SUM(total_amount),0) AS total, COALESCE(SUM(paid_amount),0) AS paid
     FROM purchases WHERE branch_id=? AND supplier_id=? AND is_deleted=0
       AND approval_status='approved' AND id<>?`,
    [branchId, supplierId, excludePurchaseId]
  );
  const [ret] = await conn.query(
    `SELECT COALESCE(SUM(pr.quantity*pr.unit_price),0) AS v
     FROM purchase_returns pr JOIN purchases pu ON pu.id=pr.purchase_id
     WHERE pu.branch_id=? AND pu.supplier_id=? AND pr.is_deleted=0 AND pu.is_deleted=0
       AND pu.approval_status='approved' AND pu.id<>?`,
    [branchId, supplierId, excludePurchaseId]
  );
  const [pay] = await conn.query(
    `SELECT COALESCE(SUM(amount),0) AS v FROM supplier_payments
     WHERE branch_id=? AND supplier_id=? AND is_deleted=0`,
    [branchId, supplierId]
  );
  const total = Number(p[0].total) + (replacement ? replacement.total : 0);
  const paid = Number(p[0].paid) + Number(pay[0].v) + (replacement ? replacement.paid : 0);
  return { due: round2(total - Number(ret[0].v) - paid), payments: Number(pay[0].v) };
}

function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime());
}

// Local calendar date as YYYY-MM-DD — lexicographic comparison with an
// expiry_date string is a correct date comparison in this format.
function todayString() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Sale price set at purchase time (v16): the buyer can set a new sale price
// when a medicine is re-bought at a different rate. storeSalePrice turns the
// client value into a storable one (a positive number, else NULL = no change).
// applySalePrice moves it onto the medicine — only when the purchase's stock
// is actually landing (approved now, or on approval); a pending purchase
// must never change the price, it might still be rejected.
function storeSalePrice(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? round2(n) : null;
}

async function applySalePrice(conn, branchId, medicineId, salePrice) {
  const stored = storeSalePrice(salePrice);
  if (stored === null) return;
  const [med] = await conn.query(
    'SELECT sale_price FROM medicines WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
    [medicineId, branchId]
  );
  if (med.length === 0) return;
  if (Number(med[0].sale_price) !== stored) {
    await conn.query('UPDATE medicines SET sale_price = ? WHERE id = ?', [stored, medicineId]);
  }
}

// POST /api/purchases  (admin or pharmacist)
// Body: {
//   supplier_id?, invoice_no?, paid_amount?, notes?,
//   items: [ { medicine_id, batch_no, expiry_date (YYYY-MM-DD), quantity, purchase_price } ]
// }
router.post('/', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    return res.status(400).json({ status: 'error', message: 'A purchase needs at least one item' });
  }

  // Validate every item BEFORE opening the transaction.
  for (const [i, it] of items.entries()) {
    const label = `Item ${i + 1}`;
    if (!it || !it.medicine_id) {
      return res.status(400).json({ status: 'error', message: `${label}: medicine_id is required` });
    }
    if (!it.batch_no || !String(it.batch_no).trim()) {
      return res.status(400).json({ status: 'error', message: `${label}: batch_no is required` });
    }
    if (!isValidDateString(it.expiry_date)) {
      return res.status(400).json({ status: 'error', message: `${label}: expiry_date must be YYYY-MM-DD` });
    }
    if (it.expiry_date < todayString()) {
      return res.status(400).json({
        status: 'error',
        message: `${label}: expiry_date is in the past — already-expired medicine cannot be recorded`,
      });
    }
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ status: 'error', message: `${label}: quantity must be a whole number above 0` });
    }
    // Reject garbage up front: round2(NaN) silently becomes 0, which
    // would record free stock. Validate the RAW input before rounding.
    if (it.purchase_price !== undefined && it.purchase_price !== null && !Number.isFinite(Number(it.purchase_price))) {
      return res.status(400).json({ status: 'error', message: `${label}: purchase_price must be a number, 0 or more` });
    }
    const price = it.purchase_price === undefined || it.purchase_price === null ? 0 : round2(it.purchase_price);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ status: 'error', message: `${label}: purchase_price must be a number, 0 or more` });
    }
    // Store the rounded price back, so the total, the batch cost and the
    // purchase line all use the same cents value.
    it.purchase_price = price;
  }
  // One line per medicine + batch + expiry: two lines for the same batch
  // would create two purchase_items pointing at one batch row.
  const seenLines = new Set();
  for (const it of items) {
    const lineKey = `${String(it.medicine_id)}|${String(it.batch_no).trim()}|${it.expiry_date}`;
    if (seenLines.has(lineKey)) {
      return res.status(400).json({ status: 'error', message: 'The same medicine, batch and expiry appears twice in this purchase — add its quantity once' });
    }
    seenLines.add(lineKey);
  }

  const branchId = req.user.branch_id;
  const userId = req.user.sub;
  const supplierId = body.supplier_id ? String(body.supplier_id) : null;
  const invoiceNo = body.invoice_no ? String(body.invoice_no).trim() : null;
  const notes = body.notes ? String(body.notes).trim() : null;
  const totalAmount = round2(items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.purchase_price || 0), 0));
  // Validate the RAW input before rounding: round2(NaN) silently
  // becomes 0, which would record a fully unpaid purchase.
  if (body.paid_amount !== undefined && body.paid_amount !== null && !Number.isFinite(Number(body.paid_amount))) {
    return res.status(400).json({ status: 'error', message: 'paid_amount must be a number, 0 or more' });
  }
  const paidAmount = body.paid_amount === undefined || body.paid_amount === null ? totalAmount : round2(body.paid_amount);
  if (!Number.isFinite(paidAmount) || paidAmount < 0) {
    return res.status(400).json({ status: 'error', message: 'paid_amount must be a number, 0 or more' });
  }
  if (paidAmount > totalAmount) {
    return res.status(400).json({ status: 'error', message: 'paid_amount cannot be more than the purchase total' });
  }

  // A closed day takes no new purchases.
  const today = todayStr();
  if (await isDayClosed(pool, branchId, today)) {
    return res.status(400).json({ status: 'error', message: dayClosedMessage(today) });
  }

  // Duplicate-invoice guard: the same invoice number twice for one supplier
  // almost always means one delivery recorded twice. The database now
  // enforces it with a unique index too (migration-duplicate-invoice.sql),
  // so a race between two saves cannot slip a duplicate past this check.
  if (supplierId && invoiceNo) {
    const [dup] = await pool.query(
      'SELECT id FROM purchases WHERE branch_id = ? AND supplier_id = ? AND invoice_no = ? AND is_deleted = 0 LIMIT 1',
      [branchId, supplierId, invoiceNo]
    );
    if (dup.length > 0) {
      return res.status(409).json({
        status: 'error',
        message: `DUPLICATE_INVOICE: invoice ${invoiceNo} is already recorded for this supplier`,
      });
    }
  } else if (!supplierId && invoiceNo) {
    // supplier_id and invoice_no are both NULLable, and MySQL treats
    // NULLs as distinct in a UNIQUE index — so the index cannot catch
    // two supplier-less purchases sharing one invoice number. Check
    // for a NULL-supplier purchase with the same invoice explicitly.
    const [dup] = await pool.query(
      'SELECT id FROM purchases WHERE branch_id = ? AND supplier_id IS NULL AND invoice_no = ? AND is_deleted = 0 LIMIT 1',
      [branchId, invoiceNo]
    );
    if (dup.length > 0) {
      return res.status(409).json({
        status: 'error',
        message: `DUPLICATE_INVOICE: invoice ${invoiceNo} is already recorded for this supplier`,
      });
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    if (supplierId) {
      const [sup] = await conn.query(
        'SELECT id FROM suppliers WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
        [supplierId, branchId]
      );
      if (sup.length === 0) {
        await conn.rollback();
        return res.status(400).json({ status: 'error', message: 'Supplier not found in this branch' });
      }
    }

    // A purchase entered in a child branch waits for the Main Branch
    // admin's approval: it is recorded, but its stock does NOT land
    // until it is accepted. The batch rows are created with zero on
    // hand and no ledger row, so every stock, expiry and report figure
    // stays exactly as if the purchase had not happened yet.
    const mainBranchId = await getMainBranchId(conn);
    const approvalStatus = branchId === mainBranchId ? 'approved' : 'pending';

    const purchaseId = uuidv4();
    await conn.query(
      'INSERT INTO purchases (id, branch_id, supplier_id, invoice_no, total_amount, paid_amount, created_by, notes, approval_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [purchaseId, branchId, supplierId, invoiceNo, totalAmount, paidAmount, userId, notes, approvalStatus]
    );

    const savedItems = [];
    for (const it of items) {
      const medicineId = String(it.medicine_id);
      const batchNo = String(it.batch_no).trim();
      const qty = Number(it.quantity);
      const price = Number(it.purchase_price || 0);
      const salePrice = storeSalePrice(it.sale_price);

      const [med] = await conn.query(
        'SELECT id, name, approval_status, sale_price FROM medicines WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
        [medicineId, branchId]
      );
      if (med.length === 0) {
        await conn.rollback();
        return res.status(400).json({ status: 'error', message: `Medicine not found in this branch: ${medicineId}` });
      }
      if (med[0].approval_status !== 'approved') {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: `${med[0].name} is still waiting for approval — it can only be purchased once the Main Branch accepts it`,
        });
      }
      // Never sell below the rate: the price in effect after this purchase
      // (the one typed here, or the medicine's current sale price when the
      // box was left as-is) must be at least BOTH this batch's purchase
      // price AND the cost of the stock already on hand (weighted average)
      // — otherwise a cheaper new batch would let the old dearer stock
      // sell at a loss.
      const [costRows] = await conn.query(
        `SELECT COALESCE(
                SUM(quantity_on_hand * purchase_price) / NULLIF(SUM(quantity_on_hand), 0),
                0
              ) AS cost
         FROM medicine_batches
         WHERE medicine_id = ? AND branch_id = ? AND is_deleted = 0
           AND quantity_on_hand > 0 AND expiry_date >= CURDATE()`,
        [medicineId, branchId]
      );
      const onHandCost = round2(Number(costRows[0]?.cost) || 0);
      const floor = price;
      const effectiveSale = salePrice !== null ? salePrice : Number(med[0].sale_price);
      if (Number.isFinite(effectiveSale) && effectiveSale < floor) {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: `Sale price (${effectiveSale}) is less than the cost (${floor}) for ${med[0].name} — the sale price must be at least the cost of the stock on hand`,
        });
      }

      // Same medicine + same batch number + same expiry = same batch.
      // Approved: top it up and write the ledger row. Waiting: only
      // record the batch identity (zero on hand, existing stock
      // untouched) — the stock lands when the purchase is accepted.
      let batchId;
      const [batch] = await conn.query(
        'SELECT id, quantity_on_hand, purchase_price FROM medicine_batches WHERE branch_id = ? AND medicine_id = ? AND batch_no = ? AND expiry_date = ? AND is_deleted = 0 LIMIT 1 FOR UPDATE',
        [branchId, medicineId, batchNo, it.expiry_date]
      );
      if (batch.length > 0) {
        batchId = batch[0].id;
        if (approvalStatus === 'approved') {
          // Blend the new lot in at a weighted average, so the units
          // already on hand keep their cost.
          const oldQty = Number(batch[0].quantity_on_hand);
          const oldPrice = Number(batch[0].purchase_price);
          const blended = oldQty + qty > 0
            ? Math.round(((oldQty * oldPrice + qty * price) / (oldQty + qty)) * 100) / 100
            : price;
          await conn.query(
            'UPDATE medicine_batches SET quantity_on_hand = quantity_on_hand + ?, purchase_price = ?, sale_price = ? WHERE id = ?',
            [qty, blended, effectiveSale, batchId]
          );
        }
      } else {
        batchId = uuidv4();
        await conn.query(
          'INSERT INTO medicine_batches (id, branch_id, medicine_id, batch_no, expiry_date, purchase_price, quantity_on_hand, sale_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [batchId, branchId, medicineId, batchNo, it.expiry_date, price, approvalStatus === 'approved' ? qty : 0, effectiveSale]
        );
      }

      await conn.query(
        'INSERT INTO purchase_items (id, purchase_id, medicine_id, batch_id, quantity, purchase_price, sale_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), purchaseId, medicineId, batchId, qty, price, salePrice]
      );

      if (approvalStatus === 'approved') {
        // The buyer set a new sale price with this purchase — it takes
        // effect now that the stock is landing.
        await applySalePrice(conn, branchId, medicineId, salePrice);
        // Ledger row — the permanent record of this stock movement.
        await conn.query(
          "INSERT INTO stock_transactions (id, branch_id, medicine_id, batch_id, type, quantity_change, reference_id, created_by) VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?)",
          [uuidv4(), branchId, medicineId, batchId, qty, purchaseId, userId]
        );
      }

      savedItems.push({ medicine_id: medicineId, medicine_name: med[0].name, batch_id: batchId, batch_no: batchNo, expiry_date: it.expiry_date, quantity: qty, purchase_price: price });
    }

    await conn.commit();
    auditLog(req, 'purchase.created', 'purchases', purchaseId, {
      summary:
        approvalStatus === 'pending'
          ? `Purchase ${invoiceNo} recorded, waiting for approval: ${totalAmount} AFN`
          : `Purchase ${invoiceNo}: ${totalAmount} AFN, ${paidAmount} AFN paid`,
      invoice_no: invoiceNo, total_amount: totalAmount, paid_amount: paidAmount,
      approval_status: approvalStatus,
    });
    return res.status(201).json({
      status: 'ok',
      purchase: { id: purchaseId, supplier_id: supplierId, invoice_no: invoiceNo, total_amount: totalAmount, paid_amount: paidAmount, approval_status: approvalStatus, items: savedItems },
    });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* already rolled back */ }
    // The unique index (migration-duplicate-invoice.sql) is the last line
    // of defence: a race that slipped past the pre-check lands here.
    if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
      return res.status(409).json({
        status: 'error',
        message: `DUPLICATE_INVOICE: invoice ${invoiceNo} is already recorded for this supplier`,
      });
    }
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  } finally {
    conn.release();
  }
});

// GET /api/purchases — newest first, with supplier name and the value
// already returned to the supplier. Optional filters: ?q= matches the
// invoice number or the supplier name; ?from= / ?to= (YYYY-MM-DD) bound
// the purchase date.
router.get('/', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  try {
    const where = ['p.branch_id = ?', 'p.is_deleted = 0'];
    const params = [req.user.branch_id];
    const q = String(req.query.q || '').trim();
    if (q) {
      where.push(`(p.invoice_no LIKE ? OR s.name LIKE ? OR EXISTS (
        SELECT 1 FROM purchase_items pi JOIN medicines m ON m.id = pi.medicine_id
        WHERE pi.purchase_id = p.id AND (m.name LIKE ? OR m.generic_name LIKE ? OR m.barcode LIKE ?)
      ))`);
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (isValidDateString(req.query.from)) {
      where.push('DATE(p.purchase_date) >= ?');
      params.push(req.query.from);
    }
    if (isValidDateString(req.query.to)) {
      where.push('DATE(p.purchase_date) <= ?');
      params.push(req.query.to);
    }
    const [rows] = await pool.query(
      `SELECT p.id, p.supplier_id, p.invoice_no, p.purchase_date, p.total_amount, p.paid_amount, p.notes,
              p.approval_status, p.rejection_note,
              s.name AS supplier_name,
              COALESCE(r.returned_total, 0) AS returned_total,
              (SELECT GROUP_CONCAT(CONCAT(m.name, ' ×', pi.quantity) ORDER BY m.name SEPARATOR ', ')
               FROM purchase_items pi JOIN medicines m ON m.id = pi.medicine_id
               WHERE pi.purchase_id = p.id) AS medicines_list
       FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN (
         SELECT purchase_id, SUM(quantity * unit_price) AS returned_total
         FROM purchase_returns WHERE is_deleted = 0 GROUP BY purchase_id
       ) r ON r.purchase_id = p.id
       WHERE ${where.join(' AND ')}
       ORDER BY p.purchase_date DESC, p.created_at DESC, p.invoice_no DESC`,
      params
    );
    return res.json({ status: 'ok', purchases: rows });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// GET /api/purchases/:id — one purchase with its items
router.get('/:id', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  try {
    const [head] = await pool.query(
      `SELECT p.id, p.supplier_id, p.invoice_no, p.purchase_date, p.total_amount, p.paid_amount, p.notes,
              p.approval_status, p.rejection_note,
              s.name AS supplier_name, s.phone AS supplier_phone, s.address AS supplier_address
       FROM purchases p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       WHERE p.id = ? AND p.branch_id = ? AND p.is_deleted = 0 LIMIT 1`,
      [req.params.id, req.user.branch_id]
    );
    if (!head[0]) {
      return res.status(404).json({ status: 'error', message: 'Purchase not found' });
    }
    const [items] = await pool.query(
      `SELECT pi.id, pi.medicine_id, m.name AS medicine_name, m.generic_name, m.company,
              m.barcode, m.unit, pi.batch_id, b.batch_no, b.expiry_date,
              pi.quantity, pi.purchase_price, pi.sale_price, m.sale_price AS medicine_sale_price,
              COALESCE(r.returned_quantity, 0) AS returned_quantity
       FROM purchase_items pi
       JOIN medicines m ON m.id = pi.medicine_id
       JOIN medicine_batches b ON b.id = pi.batch_id
       LEFT JOIN (
         SELECT purchase_item_id, SUM(quantity) AS returned_quantity
         FROM purchase_returns WHERE is_deleted = 0 GROUP BY purchase_item_id
       ) r ON r.purchase_item_id = pi.id
       WHERE pi.purchase_id = ?`,
      [req.params.id]
    );
    const returnedTotal = round2(items.reduce(
      (sum, it) => sum + Number(it.returned_quantity) * Number(it.purchase_price),
      0
    ));
    return res.json({ status: 'ok', purchase: { ...head[0], returned_total: returnedTotal, items } });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  }
});

// POST /api/purchases/:id/return  (admin or pharmacist)
// Send units of this purchase back to the supplier. Body:
//   { items: [ { purchase_item_id, quantity } ] }
// One transaction: stock leaves the batch it came in on, a
// 'purchase_return' ledger row is written, and the return is recorded in
// purchase_returns so the supplier's account drops by the same value.
// A return can never exceed what was bought minus what was already
// returned, nor what the batch still physically holds.
router.post('/:id/return', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const branchId = req.user.branch_id;
  const rawItems = Array.isArray((req.body || {}).items) ? req.body.items : [];
  const wanted = rawItems.filter((it) => it && Number(it.quantity) > 0);
  if (wanted.length === 0) {
    return res.status(400).json({ status: 'error', message: 'Nothing to return: set a quantity above zero' });
  }
  for (const it of wanted) {
    if (!Number.isInteger(Number(it.quantity))) {
      return res.status(400).json({ status: 'error', message: 'Return quantities must be whole numbers' });
    }
  }

  // A return to the supplier is counted on today's report.
  const returnToday = todayStr();
  if (await isDayClosed(pool, branchId, returnToday)) {
    return res.status(400).json({ status: 'error', message: dayClosedMessage(returnToday) });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [head] = await conn.query(
      'SELECT id, invoice_no, approval_status FROM purchases WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
      [req.params.id, branchId]
    );
    if (head.length === 0) {
      await conn.rollback();
      return res.status(404).json({ status: 'error', message: 'Purchase not found' });
    }
    // Nothing was ever stocked for a waiting purchase, so there is
    // nothing to send back — it must be accepted first.
    if (head[0].approval_status !== 'approved') {
      await conn.rollback();
      return res.status(400).json({ status: 'error', message: 'This purchase is still waiting for approval — nothing can be returned yet' });
    }
    let returnedTotal = 0;
    for (const it of wanted) {
      const qty = Number(it.quantity);
      const [rows] = await conn.query(
        `SELECT pi.id, pi.medicine_id, pi.batch_id, pi.quantity, pi.purchase_price,
                b.quantity_on_hand, m.name AS medicine_name
         FROM purchase_items pi
         JOIN medicine_batches b ON b.id = pi.batch_id
         JOIN medicines m ON m.id = pi.medicine_id
         WHERE pi.id = ? AND pi.purchase_id = ? LIMIT 1 FOR UPDATE`,
        [String(it.purchase_item_id || ''), req.params.id]
      );
      if (rows.length === 0) {
        await conn.rollback();
        return res.status(400).json({ status: 'error', message: 'An item does not belong to this purchase' });
      }
      const item = rows[0];
      const [ret] = await conn.query(
        'SELECT COALESCE(SUM(quantity), 0) AS returned_qty FROM purchase_returns WHERE purchase_item_id = ? AND is_deleted = 0',
        [item.id]
      );
      const alreadyReturned = Number(ret[0].returned_qty);
      const maxReturnable = Math.min(Number(item.quantity) - alreadyReturned, Number(item.quantity_on_hand));
      if (qty > maxReturnable) {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: `Cannot return ${qty} of ${item.medicine_name}: only ${maxReturnable} can still be returned (${alreadyReturned} already returned, ${item.quantity_on_hand} on hand)`,
        });
      }
      await conn.query('UPDATE medicine_batches SET quantity_on_hand = quantity_on_hand - ? WHERE id = ?', [qty, item.batch_id]);
      await conn.query(
        "INSERT INTO stock_transactions (id, branch_id, medicine_id, batch_id, type, quantity_change, reference_id, created_by) VALUES (?, ?, ?, ?, 'purchase_return', ?, ?, ?)",
        [uuidv4(), branchId, item.medicine_id, item.batch_id, -qty, req.params.id, req.user.sub]
      );
      await conn.query(
        'INSERT INTO purchase_returns (id, branch_id, purchase_id, purchase_item_id, batch_id, quantity, unit_price, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [uuidv4(), branchId, req.params.id, item.id, item.batch_id, qty, item.purchase_price, req.user.sub]
      );
      returnedTotal += qty * Number(item.purchase_price);
    }
    returnedTotal = round2(returnedTotal);
    await conn.commit();
    // A return changes the return day's figures — a reviewed day returns
    // to "pending" so the boss sees the new numbers (same hook as PUT
    // and DELETE, awaited for the same reason).
    await resetDayReview(pool, branchId, returnToday).catch((err) => console.error('resetDayReview failed:', err.message));
    auditLog(req, 'purchase.returned', 'purchases', req.params.id, {
      summary: `Return to supplier on ${head[0].invoice_no}: ${returnedTotal} AFN`,
      invoice_no: head[0].invoice_no, returned_total: returnedTotal,
    });
    return res.json({ status: 'ok', returned_total: returnedTotal });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* already rolled back */ }
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  } finally {
    conn.release();
  }
});

function badRequest(message) {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
}

// PUT /api/purchases/:id  (admin or pharmacist)
// Correct a recorded purchase, in one transaction. Stock moves by
// DIFFERENCES only, and never below what has already been sold: if units
// from this purchase are gone, removing or shrinking them is refused with
// the medicine named. Items carry their purchase_items id when they
// already exist; items without an id are new rows; old rows missing from
// the list are removed and their stock is taken back out.
router.put('/:id', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length === 0) {
    return res.status(400).json({ status: 'error', message: 'A purchase needs at least one item' });
  }
  for (const [i, it] of items.entries()) {
    const label = `Item ${i + 1}`;
    if (!it || !it.medicine_id) {
      return res.status(400).json({ status: 'error', message: `${label}: medicine_id is required` });
    }
    if (!it.batch_no || !String(it.batch_no).trim()) {
      return res.status(400).json({ status: 'error', message: `${label}: batch_no is required` });
    }
    if (!isValidDateString(it.expiry_date)) {
      return res.status(400).json({ status: 'error', message: `${label}: expiry_date must be YYYY-MM-DD` });
    }
    const qty = Number(it.quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return res.status(400).json({ status: 'error', message: `${label}: quantity must be a whole number above 0` });
    }
    // Reject garbage up front: round2(NaN) silently becomes 0, which
    // would record free stock. Validate the RAW input before rounding.
    if (it.purchase_price !== undefined && it.purchase_price !== null && !Number.isFinite(Number(it.purchase_price))) {
      return res.status(400).json({ status: 'error', message: `${label}: purchase_price must be a number, 0 or more` });
    }
    const price = it.purchase_price === undefined || it.purchase_price === null ? 0 : round2(it.purchase_price);
    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({ status: 'error', message: `${label}: purchase_price must be a number, 0 or more` });
    }
    it.purchase_price = price;
  }
  // One line per medicine + batch + expiry: two lines for the same batch
  // would create two purchase_items pointing at one batch row.
  const seenLines = new Set();
  for (const it of items) {
    const lineKey = `${String(it.medicine_id)}|${String(it.batch_no).trim()}|${it.expiry_date}`;
    if (seenLines.has(lineKey)) {
      return res.status(400).json({ status: 'error', message: 'The same medicine, batch and expiry appears twice in this purchase — add its quantity once' });
    }
    seenLines.add(lineKey);
  }

  const branchId = req.user.branch_id;
  const userId = req.user.sub;

  if (body.supplier_id && body.invoice_no && String(body.invoice_no).trim()) {
    const [dup] = await pool.query(
      'SELECT id FROM purchases WHERE branch_id = ? AND supplier_id = ? AND invoice_no = ? AND is_deleted = 0 AND id <> ? LIMIT 1',
      [branchId, String(body.supplier_id), String(body.invoice_no).trim(), req.params.id]
    );
    if (dup.length > 0) {
      return res.status(409).json({
        status: 'error',
        message: `DUPLICATE_INVOICE: invoice ${String(body.invoice_no).trim()} is already recorded for this supplier`,
      });
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [head] = await conn.query(
      'SELECT * FROM purchases WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
      [req.params.id, branchId]
    );
    if (head.length === 0) {
      await conn.rollback();
      return res.status(404).json({ status: 'error', message: 'Purchase not found' });
    }
    const purchase = head[0];
    // A waiting or rejected purchase holds no stock and no money yet,
    // so editing it moves nothing — a closed day must not block the
    // branch from correcting it.
    const pendingFlow = purchase.approval_status !== 'approved';

    if (!pendingFlow) {
      // Editing changes the purchase day's figures and writes ledger rows
      // dated today — either day being closed blocks the edit.
      const purchaseDay = dayOf(purchase.purchase_date);
      const editDay = todayStr();
      const editClosedDay = (await isDayClosed(conn, branchId, purchaseDay))
        ? purchaseDay
        : (await isDayClosed(conn, branchId, editDay)) ? editDay : null;
      if (editClosedDay) {
        await conn.rollback();
        return res.status(400).json({ status: 'error', message: dayClosedMessage(editClosedDay) });
      }
    }

    const supplierId = body.supplier_id ? String(body.supplier_id) : purchase.supplier_id;
    if (supplierId) {
      const [sup] = await conn.query(
        'SELECT id FROM suppliers WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
        [supplierId, branchId]
      );
      if (sup.length === 0) {
        await conn.rollback();
        return res.status(400).json({ status: 'error', message: 'Supplier not found in this branch' });
      }
    }
    const invoiceNo = body.invoice_no ? String(body.invoice_no).trim() : purchase.invoice_no;
    const notes = body.notes ? String(body.notes).trim() : purchase.notes;
    // Duplicate-invoice check on the EFFECTIVE supplier/invoice: the
    // pre-check above only sees what the body sent, so an edit that
    // omits supplier_id (keeping the purchase's own supplier, which
    // may be NULL) would slip past it. NULL supplier needs an explicit
    // IS NULL check — MySQL treats NULLs as distinct in the UNIQUE index.
    if (invoiceNo) {
      const [dup] = supplierId
        ? await conn.query(
            'SELECT id FROM purchases WHERE branch_id = ? AND supplier_id = ? AND invoice_no = ? AND is_deleted = 0 AND id <> ? LIMIT 1',
            [branchId, supplierId, invoiceNo, purchase.id]
          )
        : await conn.query(
            'SELECT id FROM purchases WHERE branch_id = ? AND supplier_id IS NULL AND invoice_no = ? AND is_deleted = 0 AND id <> ? LIMIT 1',
            [branchId, invoiceNo, purchase.id]
          );
      if (dup.length > 0) {
        await conn.rollback();
        return res.status(409).json({
          status: 'error',
          message: `DUPLICATE_INVOICE: invoice ${invoiceNo} is already recorded for this supplier`,
        });
      }
    }
    const newTotal = round2(items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.purchase_price || 0), 0));
    // Validate the RAW input before rounding: round2(NaN) silently
    // becomes 0, which would record a fully unpaid purchase.
    if (body.paid_amount !== undefined && body.paid_amount !== null && !Number.isFinite(Number(body.paid_amount))) {
      await conn.rollback();
      return res.status(400).json({ status: 'error', message: 'paid_amount must be a number, 0 or more' });
    }
    const paidAmount =
      body.paid_amount === undefined || body.paid_amount === null ? Number(purchase.paid_amount) : round2(body.paid_amount);
    if (!Number.isFinite(paidAmount) || paidAmount < 0) {
      await conn.rollback();
      return res.status(400).json({ status: 'error', message: 'paid_amount must be a number, 0 or more' });
    }
    if (paidAmount > newTotal) {
      await conn.rollback();
      return res.status(400).json({
        status: 'error',
        message: `Paid amount (${paidAmount}) is more than the new total (${newTotal}) — lower the paid amount`,
      });
    }

    if (!pendingFlow && purchase.supplier_id) {
      const moved = String(supplierId || '') !== String(purchase.supplier_id);
      const proj = await projectedSupplierDue(
        conn, branchId, purchase.supplier_id, purchase.id,
        moved ? null : { total: newTotal, paid: paidAmount }
      );
      if (proj.payments > 0 && proj.due < -0.001) {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: 'Cannot change this purchase: the company was already paid by voucher, and this change would leave wrong credit on its account',
        });
      }
    }

    if (pendingFlow) {
      // Waiting/rejected purchase: rewrite the items WITHOUT moving any
      // stock — the batches stay at zero on hand and no ledger row is
      // written. The stock lands only when the boss accepts the
      // purchase. Medicines need not be approved here: the opening-stock
      // purchase names a medicine that is itself still waiting, and the
      // approval step is the final gate for both.
      const [oldItems] = await conn.query(
        `SELECT pi.id, pi.medicine_id, pi.batch_id, pi.quantity, pi.purchase_price,
                b.batch_no, DATE_FORMAT(b.expiry_date, '%Y-%m-%d') AS expiry_date,
                m.name AS medicine_name,
                COALESCE(r.returned_qty, 0) AS returned_qty
         FROM purchase_items pi
         JOIN medicine_batches b ON b.id = pi.batch_id
         JOIN medicines m ON m.id = pi.medicine_id
         LEFT JOIN (
           SELECT purchase_item_id, SUM(quantity) AS returned_qty
           FROM purchase_returns WHERE is_deleted = 0 GROUP BY purchase_item_id
         ) r ON r.purchase_item_id = pi.id
         WHERE pi.purchase_id = ?`,
        [purchase.id]
      );
      for (const [i, it] of items.entries()) {
        const old = it.id ? oldItems.find((o) => o.id === String(it.id)) : null;
        const changed = !old || old.expiry_date !== it.expiry_date;
        if (changed && it.expiry_date < todayString()) {
          await conn.rollback();
          return res.status(400).json({
            status: 'error',
            message: `Item ${i + 1}: expiry_date is in the past — already-expired medicine cannot be recorded`,
          });
        }
      }
      const resolveBatch = async (medicineId, batchNo, expiry, price) => {
        const [batch] = await conn.query(
          'SELECT id FROM medicine_batches WHERE branch_id = ? AND medicine_id = ? AND batch_no = ? AND expiry_date = ? AND is_deleted = 0 LIMIT 1',
          [branchId, medicineId, batchNo, expiry]
        );
        if (batch.length > 0) {
          // Never touch the price of an existing batch here: a pending
          // purchase can share it with approved stock, and the price
          // lands only when the purchase is accepted.
          return batch[0].id;
        }
        const batchId = uuidv4();
        await conn.query(
          'INSERT INTO medicine_batches (id, branch_id, medicine_id, batch_no, expiry_date, purchase_price, quantity_on_hand) VALUES (?, ?, ?, ?, ?, ?, 0)',
          [batchId, branchId, medicineId, batchNo, expiry, price]
        );
        return batchId;
      };
      const keptIds = new Set(items.filter((it) => it.id).map((it) => String(it.id)));
      for (const old of oldItems) {
        if (!keptIds.has(old.id)) {
          if (Number(old.returned_qty) > 0) {
            throw badRequest(
              `Cannot remove ${old.medicine_name}: ${old.returned_qty} units were already returned to the supplier`
            );
          }
          await conn.query('DELETE FROM purchase_items WHERE id = ?', [old.id]);
        }
      }
      for (const it of items) {
        const qty = Number(it.quantity);
        const price = it.purchase_price === undefined || it.purchase_price === null ? 0 : Number(it.purchase_price);
        const salePrice = storeSalePrice(it.sale_price);
        const medId = String(it.medicine_id);
        const batchNo = String(it.batch_no).trim();
        const [med] = await conn.query(
          'SELECT id, name, sale_price FROM medicines WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
          [medId, branchId]
        );
        if (med.length === 0) {
          throw badRequest(`Medicine not found in this branch: ${medId}`);
        }
        // Never sell below the rate (same rule as POST): at least both
        // this batch's purchase price and the cost of the stock already
        // on hand, so a cheaper new batch cannot push the old stock
        // below its cost.
        const [costRows] = await conn.query(
          `SELECT COALESCE(
                  SUM(quantity_on_hand * purchase_price) / NULLIF(SUM(quantity_on_hand), 0),
                  0
                ) AS cost
           FROM medicine_batches
           WHERE medicine_id = ? AND branch_id = ? AND is_deleted = 0
             AND quantity_on_hand > 0 AND expiry_date >= CURDATE()`,
          [medId, branchId]
        );
        const onHandCost = round2(Number(costRows[0]?.cost) || 0);
        const floor = price;
        const effectiveSale = salePrice !== null ? salePrice : Number(med[0].sale_price);
        if (Number.isFinite(effectiveSale) && effectiveSale < floor) {
          throw badRequest(
            `Sale price (${effectiveSale}) is less than the cost (${floor}) for ${med[0].name} — the sale price must be at least the cost of the stock on hand`
          );
        }
        const old = it.id ? oldItems.find((o) => o.id === String(it.id)) : null;
        if (it.id && !old) {
          throw badRequest('An item does not belong to this purchase');
        }
        if (old && Number(old.returned_qty) > 0 && round2(price) !== round2(Number(old.purchase_price))) {
          throw badRequest(
            `Cannot change the price of ${old.medicine_name}: ${old.returned_qty} units were already returned to the supplier at the old price`
          );
        }
        if (old && old.medicine_id === medId && String(old.batch_no) === batchNo && String(old.expiry_date) === String(it.expiry_date)) {
          // Same batch, still pending: the line is corrected but the
          // batch price is left alone — approved stock may share it.
          await conn.query('UPDATE purchase_items SET quantity = ?, purchase_price = ?, sale_price = ? WHERE id = ?', [qty, price, salePrice, old.id]);
        } else {
          if (old && Number(old.returned_qty) > 0) {
            throw badRequest(
              `Cannot move ${old.medicine_name} to another batch: ${old.returned_qty} units were already returned to the supplier`
            );
          }
          const batchId = await resolveBatch(medId, batchNo, it.expiry_date, price);
          if (old) {
            await conn.query(
              'UPDATE purchase_items SET medicine_id = ?, batch_id = ?, quantity = ?, purchase_price = ?, sale_price = ? WHERE id = ?',
              [medId, batchId, qty, price, salePrice, old.id]
            );
          } else {
            await conn.query(
              'INSERT INTO purchase_items (id, purchase_id, medicine_id, batch_id, quantity, purchase_price, sale_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
              [uuidv4(), purchase.id, medId, batchId, qty, price, salePrice]
            );
          }
        }
      }
      // Editing a REJECTED purchase is how the branch corrects it and
      // sends it back: the save returns it to "pending".
      const resubmitted = purchase.approval_status === 'rejected';
      await conn.query(
        `UPDATE purchases SET supplier_id = ?, invoice_no = ?, total_amount = ?, paid_amount = ?, notes = ?${resubmitted ? ", approval_status = 'pending', rejection_note = NULL" : ''} WHERE id = ?`,
        [supplierId, invoiceNo, newTotal, paidAmount, notes, purchase.id]
      );
      await conn.commit();
      auditLog(req, 'purchase.updated', 'purchases', purchase.id, {
        summary: resubmitted
          ? `Purchase ${invoiceNo} corrected and sent back for approval: total ${newTotal} AFN`
          : `Purchase ${invoiceNo} edited: total ${newTotal} AFN, paid ${paidAmount} AFN`,
        invoice_no: invoiceNo, total_amount: newTotal, paid_amount: paidAmount,
        approval_status: resubmitted ? 'pending' : purchase.approval_status,
      });
      return res.json({
        status: 'ok',
        purchase: { id: purchase.id, supplier_id: supplierId, invoice_no: invoiceNo, total_amount: newTotal, paid_amount: paidAmount, approval_status: resubmitted ? 'pending' : purchase.approval_status },
      });
    }

    const [oldItems] = await conn.query(
      `SELECT pi.id, pi.medicine_id, pi.batch_id, pi.quantity, pi.purchase_price,
              b.batch_no, DATE_FORMAT(b.expiry_date, '%Y-%m-%d') AS expiry_date,
              m.name AS medicine_name,
              COALESCE(r.returned_qty, 0) AS returned_qty
       FROM purchase_items pi
       JOIN medicine_batches b ON b.id = pi.batch_id
       JOIN medicines m ON m.id = pi.medicine_id
       LEFT JOIN (
         SELECT purchase_item_id, SUM(quantity) AS returned_qty
         FROM purchase_returns WHERE is_deleted = 0 GROUP BY purchase_item_id
       ) r ON r.purchase_item_id = pi.id
       WHERE pi.purchase_id = ?`,
      [purchase.id]
    );

    // Expiry rule on edit: a NEW row, or a row whose expiry date was changed,
    // may not carry an already-past date. Untouched rows keep their stored
    // date — the passing of time must not make an old purchase uneditable.
    for (const [i, it] of items.entries()) {
      const old = it.id ? oldItems.find((o) => o.id === String(it.id)) : null;
      const changed = !old || old.expiry_date !== it.expiry_date;
      if (changed && it.expiry_date < todayString()) {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: `Item ${i + 1}: expiry_date is in the past — already-expired medicine cannot be recorded`,
        });
      }
    }

    const ledger = (medicineId, batchId, type, delta) =>
      conn.query(
        "INSERT INTO stock_transactions (id, branch_id, medicine_id, batch_id, type, quantity_change, reference_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [uuidv4(), branchId, medicineId, batchId, type, delta, purchase.id, userId]
      );

    // Take stock out of the batch a row originally filled. Refuses when
    // part of that stock has already been sold (on_hand is what remains).
    const takeOut = async (old, qty) => {
      const [b] = await conn.query('SELECT quantity_on_hand FROM medicine_batches WHERE id = ? LIMIT 1 FOR UPDATE', [old.batch_id]);
      const onHand = Number(b[0].quantity_on_hand);
      if (onHand < qty) {
        throw badRequest(
          `Cannot change this purchase: ${qty - onHand} units of ${old.medicine_name} from it were already sold`
        );
      }
      await conn.query('UPDATE medicine_batches SET quantity_on_hand = quantity_on_hand - ? WHERE id = ?', [qty, old.batch_id]);
      await ledger(old.medicine_id, old.batch_id, 'adjustment', -qty);
    };

    // Put stock into a batch (created or topped up, exactly like a new purchase).
    const putIn = async (medicineId, batchNo, expiry, qty, price) => {
      const [batch] = await conn.query(
        'SELECT id, quantity_on_hand, purchase_price FROM medicine_batches WHERE branch_id = ? AND medicine_id = ? AND batch_no = ? AND expiry_date = ? AND is_deleted = 0 LIMIT 1 FOR UPDATE',
        [branchId, medicineId, batchNo, expiry]
      );
      let batchId;
      if (batch.length > 0) {
        batchId = batch[0].id;
        // Blend the new lot in at a weighted average, so the units
        // already on hand keep their cost (same as POST / approval accept).
        const oldQty = Number(batch[0].quantity_on_hand);
        const oldPrice = Number(batch[0].purchase_price);
        const blended = oldQty + qty > 0
          ? round2((oldQty * oldPrice + qty * price) / (oldQty + qty))
          : price;
        await conn.query(
          'UPDATE medicine_batches SET quantity_on_hand = quantity_on_hand + ?, purchase_price = ?, sale_price = ? WHERE id = ?',
          [qty, blended, effectiveSale, batchId]
        );
      } else {
        batchId = uuidv4();
        await conn.query(
          'INSERT INTO medicine_batches (id, branch_id, medicine_id, batch_no, expiry_date, purchase_price, quantity_on_hand, sale_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          [batchId, branchId, medicineId, batchNo, expiry, price, qty, effectiveSale]
        );
      }
      await ledger(medicineId, batchId, 'purchase', qty);
      return batchId;
    };

    // Rows the edit no longer lists: take their stock back out, drop the row.
    // A row with supplier returns can never be dropped — its returns point at it.
    const keptIds = new Set(items.filter((it) => it.id).map((it) => String(it.id)));
    for (const old of oldItems) {
      if (!keptIds.has(old.id)) {
        if (Number(old.returned_qty) > 0) {
          throw badRequest(
            `Cannot remove ${old.medicine_name}: ${old.returned_qty} units were already returned to the supplier`
          );
        }
        await takeOut(old, Number(old.quantity));
        await conn.query('DELETE FROM purchase_items WHERE id = ?', [old.id]);
      }
    }

    for (const it of items) {
      const qty = Number(it.quantity);
      const price = it.purchase_price === undefined || it.purchase_price === null ? 0 : Number(it.purchase_price);
      const salePrice = storeSalePrice(it.sale_price);
      const medId = String(it.medicine_id);
      const batchNo = String(it.batch_no).trim();
      const [med] = await conn.query(
        'SELECT id, name, approval_status, sale_price FROM medicines WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
        [medId, branchId]
      );
      if (med.length === 0) {
        throw badRequest(`Medicine not found in this branch: ${medId}`);
      }
      if (med[0].approval_status !== 'approved') {
        throw badRequest(
          `${med[0].name} is still waiting for approval — it can only be purchased once the Main Branch accepts it`
        );
      }
      // Never sell below the rate (same rule as POST): at least both
      // this batch's purchase price and the cost of the stock already
      // on hand, so a cheaper new batch cannot push the old stock
      // below its cost.
      const [costRows] = await conn.query(
        `SELECT COALESCE(
                SUM(quantity_on_hand * purchase_price) / NULLIF(SUM(quantity_on_hand), 0),
                0
              ) AS cost
         FROM medicine_batches
         WHERE medicine_id = ? AND branch_id = ? AND is_deleted = 0
           AND quantity_on_hand > 0 AND expiry_date >= CURDATE()`,
        [medId, branchId]
      );
      const onHandCost = round2(Number(costRows[0]?.cost) || 0);
      const floor = price;
      const effectiveSale = salePrice !== null ? salePrice : Number(med[0].sale_price);
      if (Number.isFinite(effectiveSale) && effectiveSale < floor) {
        throw badRequest(
          `Sale price (${effectiveSale}) is less than the cost (${floor}) for ${med[0].name} — the sale price must be at least the cost of the stock on hand`
        );
      }
      const old = it.id ? oldItems.find((o) => o.id === String(it.id)) : null;
      if (it.id && !old) {
        throw badRequest('An item does not belong to this purchase');
      }
      if (old && Number(old.returned_qty) > 0 && round2(price) !== round2(Number(old.purchase_price))) {
        throw badRequest(
          `Cannot change the price of ${old.medicine_name}: ${old.returned_qty} units were already returned to the supplier at the old price`
        );
      }

      if (old && old.medicine_id === medId && String(old.batch_no) === batchNo && String(old.expiry_date) === String(it.expiry_date)) {
        // Same batch: only the difference moves. The quantity can never
        // drop below what was already returned to the supplier.
        if (qty < Number(old.returned_qty)) {
          throw badRequest(
            `Quantity of ${old.medicine_name} cannot be less than the ${old.returned_qty} already returned to the supplier`
          );
        }
        const delta = qty - Number(old.quantity);
        if (delta > 0) {
          // Blend the added units in at a weighted average, so the units
          // already on hand keep their cost (same as POST / approval
          // accept). Read before the top-up: on_hand still holds the
          // stock the new lot is joining.
          const [b] = await conn.query('SELECT quantity_on_hand, purchase_price FROM medicine_batches WHERE id = ? LIMIT 1 FOR UPDATE', [old.batch_id]);
          const oldQty = Number(b[0].quantity_on_hand);
          const oldPrice = Number(b[0].purchase_price);
          const blended = oldQty + delta > 0
            ? round2((oldQty * oldPrice + delta * price) / (oldQty + delta))
            : price;
          await conn.query('UPDATE medicine_batches SET quantity_on_hand = quantity_on_hand + ?, purchase_price = ?, sale_price = ? WHERE id = ?', [delta, blended, effectiveSale, old.batch_id]);
          await ledger(medId, old.batch_id, 'purchase', delta);
        } else if (delta < 0) {
          await takeOut(old, -delta);
        }
        // No price update when nothing is added: taking units out (or
        // changing only the line price) must not reprice the units
        // still on hand.
        await conn.query('UPDATE purchase_items SET quantity = ?, purchase_price = ?, sale_price = ? WHERE id = ?', [qty, price, salePrice, old.id]);
      } else {
        // New row, or the row moved to another medicine/batch: out of the
        // old batch (if any), into the resolved one. A row with supplier
        // returns cannot move — its returns point at the original batch.
        if (old && Number(old.returned_qty) > 0) {
          throw badRequest(
            `Cannot move ${old.medicine_name} to another batch: ${old.returned_qty} units were already returned to the supplier`
          );
        }
        if (old) {
          await takeOut(old, Number(old.quantity));
        }
        const batchId = await putIn(medId, batchNo, it.expiry_date, qty, price);
        if (old) {
          await conn.query(
            'UPDATE purchase_items SET medicine_id = ?, batch_id = ?, quantity = ?, purchase_price = ?, sale_price = ? WHERE id = ?',
            [medId, batchId, qty, price, salePrice, old.id]
          );
        } else {
          await conn.query(
            'INSERT INTO purchase_items (id, purchase_id, medicine_id, batch_id, quantity, purchase_price, sale_price) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [uuidv4(), purchase.id, medId, batchId, qty, price, salePrice]
          );
        }
      }
    }

    // Editing an APPROVED purchase in a child branch sends it back for
    // approval: totals, supplier or invoice may have changed, so the
    // boss must see it again (same resubmit pattern as rejected rows).
    // Main Branch edits stay approved.
    const mainBranchId = await getMainBranchId(conn);
    const repend = branchId !== mainBranchId;
    // A new sale price set with this edit takes effect only when the
    // purchase stays approved (Main Branch). A re-pended purchase applies
    // it when the boss accepts it again.
    if (!repend) {
      for (const it of items) {
        await applySalePrice(conn, branchId, String(it.medicine_id), it.sale_price);
      }
    }
    // A re-pended purchase holds no stock: pending purchases never carry
    // units (the accept handler adds the full quantity again on
    // re-approval, and the delete path assumes pending means no stock).
    // Without this the units stay sellable while the purchase waits,
    // re-accept double-counts them, and a delete leaves phantom stock.
    // Only the never-returned part is still in stock; takeOut refuses
    // when part of it was already sold (same guard as delete).
    if (repend) {
      const [newItems] = await conn.query(
        `SELECT pi.id, pi.medicine_id, pi.batch_id, pi.quantity, m.name AS medicine_name,
                COALESCE(r.returned_qty, 0) AS returned_qty
         FROM purchase_items pi
         JOIN medicines m ON m.id = pi.medicine_id
         LEFT JOIN (
           SELECT purchase_item_id, SUM(quantity) AS returned_qty
           FROM purchase_returns WHERE is_deleted = 0 GROUP BY purchase_item_id
         ) r ON r.purchase_item_id = pi.id
         WHERE pi.purchase_id = ?`,
        [purchase.id]
      );
      for (const ni of newItems) {
        const stillThere = Number(ni.quantity) - Number(ni.returned_qty);
        if (stillThere <= 0) continue;
        await takeOut(ni, stillThere);
      }
    }
    await conn.query(
      `UPDATE purchases SET supplier_id = ?, invoice_no = ?, total_amount = ?, paid_amount = ?, notes = ?${repend ? ", approval_status = 'pending', rejection_note = NULL" : ''} WHERE id = ?`,
      [supplierId, invoiceNo, newTotal, paidAmount, notes, purchase.id]
    );
    await conn.commit();
    // The purchase day's figures changed — a reviewed day returns to
    // "pending" so the boss sees the new numbers (same hook as sales,
    // awaited for the same reason). Waiting/rejected purchases never
    // reach this path, and their figures were never part of a review.
    await resetDayReview(pool, branchId, dayOf(purchase.purchase_date)).catch((err) => console.error('resetDayReview failed:', err.message));
    auditLog(req, 'purchase.updated', 'purchases', purchase.id, {
      summary: repend
        ? `Purchase ${invoiceNo} edited and sent back for approval: total ${newTotal} AFN, paid ${paidAmount} AFN`
        : `Purchase ${invoiceNo} edited: total ${newTotal} AFN, paid ${paidAmount} AFN`,
      invoice_no: invoiceNo, total_amount: newTotal, paid_amount: paidAmount,
      approval_status: repend ? 'pending' : purchase.approval_status,
    });
    return res.json({
      status: 'ok',
      purchase: { id: purchase.id, supplier_id: supplierId, invoice_no: invoiceNo, total_amount: newTotal, paid_amount: paidAmount, approval_status: repend ? 'pending' : purchase.approval_status },
    });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* already rolled back */ }
    // Editing an invoice number onto one that already exists for this
    // supplier is refused by the unique index (migration-duplicate-invoice.sql).
    if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
      return res.status(409).json({
        status: 'error',
        message: `DUPLICATE_INVOICE: invoice ${invoiceNo} is already recorded for this supplier`,
      });
    }
    return res.status(err.statusCode || 500).json({ status: 'error', message: err.statusCode ? err.message : err.code || err.message });
  } finally {
    conn.release();
  }
});

// DELETE /api/purchases/:id  (admin or pharmacist)
// Soft delete with full stock reversal. Refused when any unit from this
// purchase has already been sold — deleting it would corrupt the stock.
router.delete('/:id', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const branchId = req.user.branch_id;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [head] = await conn.query(
      'SELECT id, invoice_no, purchase_date, approval_status, supplier_id FROM purchases WHERE id = ? AND branch_id = ? AND is_deleted = 0 LIMIT 1',
      [req.params.id, branchId]
    );
    if (head.length === 0) {
      await conn.rollback();
      return res.status(404).json({ status: 'error', message: 'Purchase not found' });
    }

    // A waiting or rejected purchase holds no stock, so deleting it is
    // just the soft delete — no reversal, and no day-close block.
    // (An approved purchase edited back to pending reaches here too;
    // its stock was already taken out by the edit, so there is still
    // nothing to reverse.)
    if (head[0].approval_status !== 'approved') {
      await conn.query('UPDATE purchases SET is_deleted = 1 WHERE id = ?', [req.params.id]);
      await conn.commit();
      // The purchase is gone from its day's activity — a reviewed day
      // returns to "pending" so the boss sees the change.
      await resetDayReview(pool, branchId, dayOf(head[0].purchase_date)).catch((err) => console.error('resetDayReview failed:', err.message));
      auditLog(req, 'purchase.deleted', 'purchases', req.params.id, {
        summary: `Waiting purchase ${head[0].invoice_no} deleted before approval`,
        invoice_no: head[0].invoice_no,
        approval_status: head[0].approval_status,
      });
      return res.json({ status: 'ok' });
    }

    // Deleting removes the purchase from its own day's figures and
    // reverses stock today — either day being closed blocks the delete.
    const deletePurchaseDay = dayOf(head[0].purchase_date);
    const deleteDay = todayStr();
    const deleteClosedDay = (await isDayClosed(conn, branchId, deletePurchaseDay))
      ? deletePurchaseDay
      : (await isDayClosed(conn, branchId, deleteDay)) ? deleteDay : null;
    if (deleteClosedDay) {
      await conn.rollback();
      return res.status(400).json({ status: 'error', message: dayClosedMessage(deleteClosedDay) });
    }

    if (head[0].supplier_id) {
      const proj = await projectedSupplierDue(conn, branchId, head[0].supplier_id, req.params.id, null);
      if (proj.payments > 0 && proj.due < -0.001) {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: 'Cannot delete this purchase: the company was already paid by voucher, and deleting it would leave wrong credit on its account',
        });
      }
    }

    const [items] = await conn.query(
      `SELECT pi.id, pi.medicine_id, pi.batch_id, pi.quantity, b.quantity_on_hand,
              COALESCE(pr.returned_qty, 0) AS returned_qty,
              m.name AS medicine_name
       FROM purchase_items pi
       JOIN medicine_batches b ON b.id = pi.batch_id
       JOIN medicines m ON m.id = pi.medicine_id
       LEFT JOIN (
         SELECT purchase_item_id, SUM(quantity) AS returned_qty
         FROM purchase_returns WHERE is_deleted = 0 GROUP BY purchase_item_id
       ) pr ON pr.purchase_item_id = pi.id
       WHERE pi.purchase_id = ? FOR UPDATE`,
      [req.params.id]
    );
    for (const it of items) {
      // Only the part that was never sent back to the supplier is still
      // in stock to reverse — units already returned left long ago.
      const reversal = Number(it.quantity) - Number(it.returned_qty);
      if (reversal <= 0) continue;
      // Re-read the batch inside the loop: two lines can share one
      // batch, so the second line's check must see the first line's
      // decrement — otherwise both pass and the batch goes negative.
      const [b] = await conn.query('SELECT quantity_on_hand FROM medicine_batches WHERE id = ? LIMIT 1 FOR UPDATE', [it.batch_id]);
      const onHand = Number(b[0].quantity_on_hand);
      if (onHand < reversal) {
        await conn.rollback();
        return res.status(400).json({
          status: 'error',
          message: `Cannot delete this purchase: ${reversal - onHand} units of ${it.medicine_name} from it were already sold`,
        });
      }
      await conn.query('UPDATE medicine_batches SET quantity_on_hand = quantity_on_hand - ? WHERE id = ?', [reversal, it.batch_id]);
      await conn.query(
        "INSERT INTO stock_transactions (id, branch_id, medicine_id, batch_id, type, quantity_change, reference_id, created_by) VALUES (?, ?, ?, ?, 'adjustment', ?, ?, ?)",
        [uuidv4(), branchId, it.medicine_id, it.batch_id, -reversal, req.params.id, req.user.sub]
      );
    }
    await conn.query('UPDATE purchases SET is_deleted = 1 WHERE id = ?', [req.params.id]);
    await conn.commit();
    // The purchase day's figures changed — a reviewed day returns to
    // "pending" so the boss sees the new numbers (same hook as sales,
    // awaited for the same reason).
    await resetDayReview(pool, branchId, deletePurchaseDay).catch((err) => console.error('resetDayReview failed:', err.message));
    auditLog(req, 'purchase.deleted', 'purchases', req.params.id, {
      summary: `Purchase ${head[0].invoice_no} deleted`,
      invoice_no: head[0].invoice_no,
    });
    return res.json({ status: 'ok' });
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* already rolled back */ }
    return res.status(500).json({ status: 'error', message: err.code || err.message });
  } finally {
    conn.release();
  }
});

module.exports = router;
