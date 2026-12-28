const express = require('express');
const { v4: uuidv4 } = require('uuid');
const pool = require('../db');
const { authRequired, requireRole } = require('../middleware/auth');
const router = express.Router();
router.get('/', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, title, category, amount, expense_date, note, created_at FROM expenses WHERE branch_id = ? ORDER BY expense_date DESC, created_at DESC',
      [req.user.branch_id]
    );
    return res.json({ status: 'ok', expenses: rows });
  } catch (err) { return res.status(500).json({ status: 'error', message: err.code || err.message }); }
});
router.post('/', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const amount = Number(b.amount);
  const date = String(b.expense_date || '').slice(0, 10);
  if (!title || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ status: 'error', message: 'Title, amount and date are required' });
  }
  try {
    const id = uuidv4();
    await pool.query(
      'INSERT INTO expenses (id, branch_id, title, category, amount, expense_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, req.user.branch_id, title, String(b.category || '').trim() || null, amount, date, String(b.note || '').trim() || null, req.user.id]
    );
    return res.status(201).json({ status: 'ok', id });
  } catch (err) { return res.status(500).json({ status: 'error', message: err.code || err.message }); }
});
router.delete('/:id', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  try {
    await pool.query('DELETE FROM expenses WHERE id = ? AND branch_id = ?', [req.params.id, req.user.branch_id]);
    return res.json({ status: 'ok' });
  } catch (err) { return res.status(500).json({ status: 'error', message: err.code || err.message }); }
});
router.put('/:id', authRequired, requireRole('admin', 'pharmacist'), async (req, res) => {
  const b = req.body || {};
  try {
    await pool.query('UPDATE expenses SET title = ?, category = ?, amount = ?, expense_date = ? WHERE id = ? AND branch_id = ?',
      [String(b.title || '').trim(), String(b.category || '').trim() || null, Number(b.amount), String(b.expense_date || '').slice(0, 10), req.params.id, req.user.branch_id]);
    return res.json({ status: 'ok' });
  } catch (err) { return res.status(500).json({ status: 'error', message: err.code || err.message }); }
});
module.exports = router;
