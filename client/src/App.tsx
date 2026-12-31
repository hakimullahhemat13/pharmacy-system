import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, getToken, setToken, getStoredServerHost, setServerHost, isNativeApp } from './api';
import { type Lang, LANG_NAMES, dirFor, t } from './i18n';

interface User {
  id: string;
  full_name: string;
  username: string;
  role: string;
  // The login response carries this (the server puts the user's branch
  // in the token too); the approvals fallback below compares it with
  // the Main Branch id from the branches list.
  branch_id?: string;
  language: string;
}

interface Summary {
  sales_count: number;
  items_sold: number;
  revenue: number;
  cost_total: number;
  discount_total: number;
  profit: number;
  returns_total?: number;
  returned_items?: number;
}

interface Batch {
  batch_id: string;
  batch_no: string;
  expiry_date: string;
  quantity_on_hand: number;
  purchase_price: number | string;
  medicine_name: string;
  days_remaining: number;
  level: 'expired' | 'critical' | 'warning' | 'ok';
}

interface StockRow {
  medicine_id: string;
  name: string;
  generic_name: string | null;
  company: string | null;
  barcode: string | null;
  unit: string;
  category: string | null;
  sale_price: number | string;
  min_stock: number;
  warn_months: number;
  approval_status?: string;
  rejection_note?: string | null;
  created_at: string;
  total_quantity: number;
  batch_count: number;
  cost_price: number | string;
  low_stock: boolean;
  nearest_expiry?: string | null;
}

interface SaleItemDetail {
  item_id: string;
  medicine_id: string;
  medicine_name: string;
  batch_id: string;
  batch_no: string;
  expiry_date: string;
  quantity: number;
  unit_price: number | string;
  list_price?: number | string | null;
  discount_percent?: number | string | null;
  cost_price: number | string;
  returned_quantity: number;
}

interface SalePayment {
  id: string;
  amount: number | string;
  created_at: string;
}

interface SaleDetail {
  id: string;
  invoice_no: string;
  sale_date: string;
  total_amount: number | string;
  discount: number | string;
  net_total: number | string;
  paid_amount: number | string | null;
  voided_at: string | null;
  customer_name: string | null;
  customer_phone?: string | null;
  old_balance?: number;
  seller_name?: string | null;
  items: SaleItemDetail[];
  payments?: SalePayment[];
  paid_total?: number;
  due_amount?: number;
  refunded_total?: number;
}

interface Customer {
  id: string;
  name: string;
  phone: string | null;
  due_total?: number | string;
}

interface CustomerFull extends Customer {
  created_at: string;
}

interface CustomerHistorySale {
  id: string;
  invoice_no: string;
  sale_date: string;
  net_total: number | string;
  items: number;
  refunded_total?: number | string;
  paid_total?: number | string;
  due_amount?: number | string;
  voided?: number;
}

interface BillItem {
  medicine_id: string;
  name: string;
  unit_price: string;
  original_price: number;
  cost_price: number;
  discount_percent: string;
  quantity: number;
}

interface SaleRow {
  id: string;
  invoice_no: string;
  sale_date: string;
  net_total: number | string;
  customer_name: string | null;
  seller_name?: string | null;
  items_sold?: number;
  items_returned?: number;
  refunded_total?: number;
  paid_total?: number;
  due_amount?: number;
  voided?: number;
  medicines_list?: string | null;
}

interface MedOption {
  id: string;
  name: string;
  generic_name?: string | null;
  sale_price?: number | string;
  approval_status?: string;
}

interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  created_at: string;
}

interface SupplierRow extends Supplier {
  address: string | null;
  purchases_total: number | string;
  paid_total: number | string;
  due_total: number | string;
  bills_count?: number | string;
  paid_bills_count?: number | string;
  due_bills_count?: number | string;
}

interface SupplierPaymentRow {
  id: string;
  amount: number | string;
  created_at: string;
}

interface SupplierDetail extends SupplierRow {
  purchases: PurchaseRow[];
  payments: SupplierPaymentRow[];
}

interface PurchaseRow {
  id: string;
  supplier_id: string | null;
  invoice_no: string | null;
  purchase_date: string;
  created_at?: string;
  total_amount: number | string;
  paid_amount: number | string;
  supplier_name: string | null;
  returned_total: number | string;
  medicines_count?: number | string;
  total_quantity?: number | string;
  approval_status?: string;
  rejection_note?: string | null;
  medicines_list?: string | null;
}

interface ApprovalCounts {
  medicines: number;
  purchases: number;
  days: number;
  total: number;
}

interface PendingMedicine {
  id: string;
  branch_id: string;
  branch_name: string;
  name: string;
  generic_name: string | null;
  company: string | null;
  barcode: string | null;
  unit: string;
  category: string | null;
  sale_price: number | string;
  min_stock: number;
  warn_months: number;
  created_at: string;
}

interface PendingPurchaseItem {
  medicine_name: string;
  batch_no: string;
  expiry_date: string;
  quantity: number;
  purchase_price: number | string;
}

interface PendingPurchase {
  id: string;
  branch_id: string;
  branch_name: string;
  invoice_no: string | null;
  purchase_date: string;
  total_amount: number | string;
  paid_amount: number | string;
  notes: string | null;
  supplier_name: string | null;
  items: PendingPurchaseItem[];
}

interface DayReviewSummary {
  sales_count: number;
  items_sold: number;
  revenue: number;
  cost_total: number;
  profit: number;
  returns_total: number;
  returned_items: number;
  purchase_bills: number;
  items_bought: number;
  purchase_cost: number;
}

interface DayReviewRow {
  branch_id: string;
  branch_name: string;
  date: string;
  review_status: 'pending' | 'accepted' | 'rejected';
  review_note: string | null;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  summary: DayReviewSummary;
}

interface PurchaseDetailItem {
  id: string;
  medicine_id: string;
  medicine_name: string;
  generic_name?: string | null;
  company?: string | null;
  barcode?: string | null;
  unit?: string | null;
  sale_price?: number | string | null;
  medicine_sale_price?: number | string | null;
  batch_id: string;
  batch_no: string;
  expiry_date: string;
  quantity: number;
  purchase_price: number | string;
  returned_quantity: number | string;
}

interface PurchaseDetail extends PurchaseRow {
  due_amount?: number;
  notes?: string | null;
  supplier_phone?: string | null;
  supplier_address?: string | null;
  items: PurchaseDetailItem[];
}

interface PurchaseItemDraft {
  id?: string;
  medicine_id: string;
  batch_no: string;
  expiry_date: string;
  quantity: string;
  purchase_price: string;
  sale_price: string;
}

interface DayRow {
  day: string;
  sales_count: number;
  revenue: number;
  cost_total: number;
  profit: number;
}

interface MonthRow {
  month: number;
  sales_count: number;
  revenue: number;
  cost_total: number;
  profit: number;
}

interface MedRow {
  id: string;
  name: string;
  quantity: number;
  revenue: number;
  cost_total: number;
  profit: number;
}

interface StockTotals {
  cost_total: number;
  sale_value: number;
  expected_profit: number;
  cost_expiring: number;
  cost_expired: number;
}

interface StockMedRow {
  id: string;
  name: string;
  quantity: number;
  cost_total: number;
  sale_value: number;
  expected_profit: number;
}

interface StockData {
  totals: StockTotals;
  medicines: StockMedRow[];
}

interface PurchRow {
  id: string | null;
  name: string;
  bills: number;
  bought: number;
  returned: number;
  paid: number;
  net: number;
}

type Page = 'dashboard' | 'medicines' | 'expiry' | 'sales' | 'salesReturn' | 'customerVoucher' | 'addStock' | 'purchases' | 'purchaseReturn' | 'companyVoucher' | 'availableStock' | 'suppliers' | 'reports' | 'customers' | 'backup' | 'settings' | 'approvals' | 'whatsapp' | 'rejected' | 'approved' | 'companyBills' | 'customerBills' | 'expenses';

const USER_KEY = 'pharmacy_user';
const LANG_KEY = 'pharmacy_lang';

function loadUser(): User | null {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function loadLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  return saved === 'en' || saved === 'fa' || saved === 'ps' ? saved : 'ps';
}

function fmt(n: number): string {
  const v = Number(n);
  // Money keeps 2 decimals (100.10, not 100.1); whole counts stay whole
  // (5 bills, not 5.00) — fmt() is shared by both, so integers get no decimals.
  return Number.isInteger(v)
    ? v.toLocaleString('en-US')
    : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// 24-hour "HH:MM" → 12-hour "H:MM AM/PM", like the SENAN sample bill.
// The value comes from the server (the pharmacy computer in Afghanistan),
// so it is already Afghanistan local time — this only changes the shape.
function time12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h) || mStr === undefined) return hhmm;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${ampm}`;
}

// The WhatsApp daily summary text, shared by the Reports button and the
// Dashboard button so both send exactly the same report. `cash` is null
// when the figures come from another branch (cash stays local), and then
// the message carries sales + purchases only.
function buildWaSummaryMessage(
  lang: Lang,
  branchName: string,
  date: string,
  s: Summary,
  purchBills: number,
  purchNet: number,
  cash: {
    till: number;
    customerPayments: number;
    refunds: number;
    supplierPaid: number;
    expected: number;
  } | null,
  closed: boolean
): string {
  const returnsTotal = Number(s.returns_total || 0);
  const lines: string[] = [];
  lines.push(`📋 ${t(lang, 'waTitle')} — ${branchName} — ${date}`);
  lines.push('');
  lines.push(
    `🛒 ${t(lang, 'waSales')}: ${fmt(s.sales_count)} ${t(lang, 'waBills')}, ${fmt(s.items_sold)} ${t(lang, 'waItems')}`
  );
  lines.push(`💰 ${t(lang, 'waTotal')}: ${fmt(s.revenue)} AFN`);
  lines.push(`📈 ${t(lang, 'waProfit')}: ${fmt(s.profit)} AFN`);
  lines.push(
    `↩️ ${t(lang, 'waReturns')}: ${fmt(returnsTotal)} AFN (${fmt(Number(s.returned_items || 0))} ${t(lang, 'waItems')})`
  );
  if (cash) {
    // Credit given at the till: what the day's bills totalled, minus what
    // customers paid at the till. Revenue is already net of returns, so
    // the returns are added back first.
    const creditGiven = Math.max(
      0,
      Math.round((Number(s.revenue) + returnsTotal - Number(cash.till)) * 100) / 100
    );
    lines.push(`💵 ${t(lang, 'waCash')}: ${fmt(cash.till)} AFN`);
    lines.push(`📒 ${t(lang, 'waCreditGiven')}: ${fmt(creditGiven)} AFN`);
    lines.push(`🤝 ${t(lang, 'waCustPay')}: ${fmt(cash.customerPayments)} AFN`);
  }
  lines.push('');
  lines.push(`📦 ${t(lang, 'waPurchases')}: ${fmt(purchNet)} AFN (${fmt(purchBills)} ${t(lang, 'waBills')})`);
  if (cash) {
    lines.push(`🏭 ${t(lang, 'waSuppPay')}: ${fmt(cash.supplierPaid)} AFN`);
    lines.push('');
    lines.push(`💵 ${t(lang, 'waExpected')}: ${fmt(cash.expected)} AFN`);
    lines.push(`🔒 ${closed ? t(lang, 'waClosed') : t(lang, 'waOpen')}`);
  }
  return lines.join('\n');
}

// A mobile number, when given, is exactly 10 digits (empty = not given).
const validPhone = (p: string) => p.trim() === '' || /^\d{10}$/.test(p.trim());

function LangMenu({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = () => setOpen(false); document.addEventListener('click', h); document.addEventListener('close-topbar', h); return () => { document.removeEventListener('click', h); document.removeEventListener('close-topbar', h); }; }, []);
  const choose = async (l: Lang) => {
    setOpen(false);
    try { await api.put('/settings/language', { language: l }); } catch { /* keep UI choice */ }
    setLang(l);
  };
  return (
    <div className="lang-menu">
      <button type="button" className="notif-bell" onClick={(e) => { e.stopPropagation(); const v = !open; document.dispatchEvent(new Event('close-topbar')); setOpen(v); }} title={t(lang, 'languageLabel')} aria-label={t(lang, 'languageLabel')}>🌐</button>
      {open && (
        <div className="lang-dropdown">
          {(Object.keys(LANG_NAMES) as Lang[]).map((l) => (
            <button key={l} type="button" className={l === lang ? 'active' : ''} onClick={() => choose(l)}>
              <span>{LANG_NAMES[l]}</span>
              <img className="lang-flag-img" src={l === 'en' ? '/flag-us.png' : '/flag-af.png'} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GlobalSearch({ lang, onNavigate }: { lang: Lang; onNavigate: (p: Page) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = () => setOpen(false); document.addEventListener('click', h); document.addEventListener('close-topbar', h); return () => { document.removeEventListener('click', h); document.removeEventListener('close-topbar', h); }; }, []);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ label: string; page: Page }[]>([]);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [branchName, setBranchName] = useState('');
  const [branchId, setBranchId] = useState('');
  useEffect(() => {
    if (open && branches.length === 0) {
      api.get('/branches').then((d) => setBranches(d.branches || [])).catch(() => {});
    }
  }, [open, branches.length]);
  useEffect(() => {
    if (!open || q.trim().length < 2) { setResults([]); return; }
    const id = setTimeout(async () => {
      const out: { label: string; page: Page }[] = [];
      try {
        const bp = branchId ? `&branch_id=${branchId}` : '';
        const med = await api.get(`/medicines?q=${encodeURIComponent(q.trim())}${bp}`).catch(() => null);
        (med?.medicines || []).slice(0, 5).forEach((m: { name: string }) => out.push({ label: `💊 ${m.name}`, page: 'medicines' }));
        const cust = await api.get(`/customers${branchId ? `?branch_id=${branchId}` : ''}`).catch(() => null);
        (cust?.customers || []).filter((c: { name: string }) => c.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 3)
          .forEach((c: { name: string }) => out.push({ label: `👥 ${c.name}`, page: 'customers' }));
        const sup = await api.get(`/suppliers${branchId ? `?branch_id=${branchId}` : ''}`).catch(() => null);
        (sup?.suppliers || []).filter((c: { name: string }) => c.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 3)
          .forEach((c: { name: string }) => out.push({ label: `🏢 ${c.name}`, page: 'suppliers' }));
      } catch { /* ignore */ }
      setResults(out);
    }, 300);
    return () => clearTimeout(id);
  }, [open, q, branchId]);
  return (
    <div className="lang-menu">
      <button type="button" className="notif-bell" onClick={(e) => { e.stopPropagation(); const v = !open; document.dispatchEvent(new Event('close-topbar')); setOpen(v); }} title={t(lang, 'search')} aria-label={t(lang, 'search')}>🔍</button>
      {open && (
        <div className="lang-dropdown global-search">
          <div className="gs-title">🗂️ {t(lang, 'representative')}</div>
          <select className="gs-select" value={branchId} onChange={(e) => { setBranchId(e.target.value); setBranchName(branches.find((b) => b.id === e.target.value)?.name || ''); }}>
            <option value="">-- {t(lang, 'chooseRepresentative')} --</option>
            {branches.map((b) => (<option key={b.id} value={b.id}>{b.name}</option>))}
          </select>
          <div className="gs-card">
            <div className="gs-input">
              <span>🔍</span>
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, 'search')} />
            </div>
            {branchName && <button type="button" onClick={() => { setOpen(false); onNavigate('dashboard'); }}>{branchName}</button>}
            {results.map((r, i) => (
              <button key={i} type="button" onClick={() => { setOpen(false); onNavigate(r.page); }}>{r.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function LowStockMenu({ lang, onNavigate }: { lang: Lang; onNavigate: (p: Page) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = () => setOpen(false); document.addEventListener('click', h); document.addEventListener('close-topbar', h); return () => { document.removeEventListener('click', h); document.removeEventListener('close-topbar', h); }; }, []);
  const [items, setItems] = useState<{ name: string; barcode: string; category: string; total_quantity: number }[]>([]);
  useEffect(() => {
    api.get('/stock').then((d) => {
      const low = (d.stock || []).filter((r: { total_quantity: number; min_stock: number }) => Number(r.total_quantity) <= Number(r.min_stock));
      low.sort((a: { total_quantity: number }, b: { total_quantity: number }) => a.total_quantity - b.total_quantity);
      setItems(low);
    }).catch(() => {});
  }, []);
  return (
    <div className="lang-menu">
      <button type="button" className="notif-bell" onClick={(e) => { e.stopPropagation(); const v = !open; document.dispatchEvent(new Event('close-topbar')); setOpen(v); }} title={t(lang, 'finishingItems')} aria-label={t(lang, 'finishingItems')}>
        📦{items.length > 0 && <span className="notif-badge">{items.length}</span>}
      </button>
      {open && (
        <div className="lang-dropdown lowstock-menu">
          <div className="lowstock-head">
            <span className="lowstock-count">{items.length}</span>
            <strong>{t(lang, 'finishingItems')}</strong>
            <span>🗂️</span>
          </div>
          <div className="lowstock-list">
            {items.map((r, i) => (
              <div key={i} className="lowstock-row">
                <div>
                  <div className="lowstock-name">{r.name}</div>
                  <div className="muted">{r.barcode} · {r.category}</div>
                </div>
                {Number(r.total_quantity) <= 0
                  ? <span className="badge-out">{t(lang, 'stockFinished')}</span>
                  : <span className="badge-low">{t(lang, 'quantity')}: {r.total_quantity}</span>}
              </div>
            ))}
          </div>
          <button type="button" className="lowstock-footer" onClick={() => { setOpen(false); onNavigate('availableStock'); }}>
            <span>→</span> {t(lang, 'goToList')}
          </button>
        </div>
      )}
    </div>
  );
}

function ExpiryMenu({ lang, onNavigate }: { lang: Lang; onNavigate: (p: Page) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = () => setOpen(false); document.addEventListener('click', h); document.addEventListener('close-topbar', h); return () => { document.removeEventListener('click', h); document.removeEventListener('close-topbar', h); }; }, []);
  const [items, setItems] = useState<{ medicine_name: string; barcode: string; expiry_date: string; days_remaining: number }[]>([]);
  useEffect(() => {
    api.get('/stock/expiring').then((d) => setItems(d.batches || [])).catch(() => {});
  }, []);
  return (
    <div className="lang-menu">
      <button type="button" className="notif-bell" onClick={(e) => { e.stopPropagation(); const v = !open; document.dispatchEvent(new Event('close-topbar')); setOpen(v); }} title={t(lang, 'expiringItems')} aria-label={t(lang, 'expiringItems')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M10 14l4 4M14 14l-4 4"/></svg>{items.length > 0 && <span className="notif-badge badge-orange">{items.length}</span>}
      </button>
      {open && (
        <div className="lang-dropdown lowstock-menu">
          <div className="lowstock-head expiry-head">
            <span className="lowstock-count">{items.length}</span>
            <strong>{t(lang, 'expiringItems')}</strong>
            <span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4M10 14l4 4M14 14l-4 4"/></svg></span>
          </div>
          <div className="lowstock-list">
            {items.map((r, i) => (
              <div key={i} className="lowstock-row">
                <div>
                  <div className="lowstock-name">{r.medicine_name}</div>
                  <div className="muted">{r.barcode} · {String(r.expiry_date).slice(0, 10)}</div>
                </div>
                {Number(r.days_remaining) < 0
                  ? <span className="badge-out">{t(lang, 'expiredBadge')}</span>
                  : <span className="badge-low">{r.days_remaining}</span>}
              </div>
            ))}
          </div>
          <button type="button" className="lowstock-footer expiry-footer" onClick={() => { setOpen(false); onNavigate('expiry'); }}>
            <span>→</span> {t(lang, 'goToList')}
          </button>
        </div>
      )}
    </div>
  );
}

function ApprovalsMenu({ lang, count, onNavigate, variant }: { lang: Lang; count: number; onNavigate: (p: Page) => void; variant?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = () => setOpen(false); document.addEventListener('click', h); document.addEventListener('close-topbar', h); return () => { document.removeEventListener('click', h); document.removeEventListener('close-topbar', h); }; }, []);
  const [rows, setRows] = useState<{ title: string; sub: string; date: string }[]>([]);
  useEffect(() => {
    if (!open) return;
    api.get('/approvals/pending').then((d) => {
      const out: { title: string; sub: string; date: string }[] = [];
      (d.medicines || []).forEach((m: { name: string; branch_name: string; created_at: string }) =>
        out.push({ title: m.name, sub: m.branch_name, date: String(m.created_at).slice(0, 10) }));
      (d.purchases || []).forEach((m: { invoice_no: string; branch_name: string; purchase_date: string }) =>
        out.push({ title: m.invoice_no, sub: m.branch_name, date: String(m.purchase_date).slice(0, 10) }));
      (d.days || []).forEach((m: { branch_name?: string; date: string }) =>
        out.push({ title: m.branch_name || '', sub: m.date, date: m.date }));
      setRows(out);
    }).catch(() => {});
  }, [open]);
  return (
    <div className="lang-menu">
      <button type="button" className="notif-bell" onClick={(e) => { e.stopPropagation(); const v = !open; document.dispatchEvent(new Event('close-topbar')); setOpen(v); }} title={t(lang, variant === 'unapproved' ? 'unapprovedTransactions' : 'approvals')} aria-label={t(lang, variant === 'unapproved' ? 'unapprovedTransactions' : 'approvals')}>
        🔔{count > 0 && <span className="notif-badge badge-blue">{count}</span>}
      </button>
      {open && (
        <div className="lang-dropdown lowstock-menu">
          <div className={`lowstock-head ${variant === 'unapproved' ? 'unapproved-head' : 'approvals-head'}`}>
            <span className="lowstock-count">{count}</span>
            <strong>{t(lang, variant === 'unapproved' ? 'unapprovedTransactions' : 'approvals')}</strong>
            <span>🔔</span>
          </div>
          <div className="lowstock-list">
            {rows.map((r, i) => (
              <div key={i} className="lowstock-row">
                <div>
                  <div className="lowstock-name">{r.title}</div>
                  <div className="muted">{r.sub}</div>
                </div>
                <span className="muted">{r.date}</span>
              </div>
            ))}
          </div>
          <button type="button" className={`lowstock-footer ${variant === 'unapproved' ? 'unapproved-footer' : 'approvals-footer'}`} onClick={() => { setOpen(false); onNavigate('approvals'); }}>
            <span>→</span> {t(lang, 'goToList')}
          </button>
        </div>
      )}
    </div>
  );
}

function RejectedMenu({ lang, onNavigate }: { lang: Lang; onNavigate: (p: Page) => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { const h = () => setOpen(false); document.addEventListener('click', h); document.addEventListener('close-topbar', h); return () => { document.removeEventListener('click', h); document.removeEventListener('close-topbar', h); }; }, []);
  const [rows, setRows] = useState<{ invoice_no: string; customer_name: string; sale_date: string }[]>([]);
  useEffect(() => {
    api.get('/sales').then((d) => {
      const voided = (d.sales || []).filter((r: { voided: number }) => Number(r.voided) === 1);
      setRows(voided);
    }).catch(() => {});
  }, []);
  return (
    <div className="lang-menu">
      <button type="button" className="notif-bell" onClick={(e) => { e.stopPropagation(); const v = !open; document.dispatchEvent(new Event('close-topbar')); setOpen(v); }} title={t(lang, 'rejectedTransactions')} aria-label={t(lang, 'rejectedTransactions')}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>{rows.length > 0 && <span className="notif-badge badge-blue">{rows.length}</span>}
      </button>
      {open && (
        <div className="lang-dropdown lowstock-menu">
          <div className="lowstock-head approvals-head">
            <span className="lowstock-count">{rows.length}</span>
            <strong>{t(lang, 'rejectedTransactions')}</strong>
            <span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg></span>
          </div>
          <div className="lowstock-list">
            {rows.map((r, i) => (
              <button key={i} type="button" className="lowstock-row rejected-row" onClick={() => { setOpen(false); onNavigate('sales'); }}>
                <div>
                  <div className="lowstock-name">{t(lang, 'sales')}</div>
                  <div className="muted">{String(r.sale_date).slice(0, 10)} · {r.invoice_no} · {r.customer_name || ''}</div>
                </div>
                <span className="muted">{String(r.sale_date).slice(0, 10)}</span>
              </button>
            ))}
          </div>
          <button type="button" className="lowstock-footer approvals-footer" onClick={() => { setOpen(false); onNavigate('sales'); }}>
            <span>→</span> {t(lang, 'goToList')}
          </button>
        </div>
      )}
    </div>
  );
}

function CompanyBillsPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<{ invoice_no: string; supplier_name: string; purchase_date: string; total_amount: number; paid_amount: number; medicines_list: string }[]>([]);
  const [q, setQ] = useState('');
  const [range, setRange] = useState('all');
  const [day, setDay] = useState('');
  const [dayTo, setDayTo] = useState('');
  const [dialog, setDialog] = useState('');
  useEffect(() => { api.get('/purchases').then((d) => setRows(d.purchases || [])).catch(() => {}); }, []);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kabul' });
  const shown = rows.filter((r) => {
    const d = String(r.purchase_date).slice(0, 10);
    if (range === 'today' && d !== today) return false;
    if (range === 'month' && d.slice(0, 7) !== today.slice(0, 7)) return false;
    if (range === 'year' && d.slice(0, 4) !== today.slice(0, 4)) return false;
    if (day && d < day) return false;
    if (dayTo && d > dayTo) return false;
    return !q.trim() || `${r.invoice_no} ${r.supplier_name || ''} ${r.medicines_list || ''}`.toLowerCase().includes(q.trim().toLowerCase());
  });
  return (
    <>
      <div className="dash-head"><h2>🧾 {t(lang, 'companyBills')}</h2></div>
      <div className="panel">
        <div className="list-toolbar">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, 'searchBillsPh')} />
          <span className="toolbar-btns">
            <button type="button" className={range === 'all' ? 'btn-save' : ''} onClick={() => setRange('all')}>{t(lang, 'allBills')}</button>
            <button type="button" className={range === 'today' ? 'btn-save' : ''} onClick={() => setRange('today')}>{t(lang, 'todayBills')}</button>
            <button type="button" className={range === 'month' ? 'btn-save' : ''} onClick={() => setRange('month')}>{t(lang, 'monthBills')}</button>
            <button type="button" className={range === 'year' ? 'btn-save' : ''} onClick={() => setRange('year')}>{t(lang, 'yearBills')}</button>
            <label>{t(lang, 'fromDate')} <input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label><label>{t(lang, 'toDate')} <input type="date" value={dayTo} onChange={(e) => setDayTo(e.target.value)} /></label>
          </span>
        </div>
        <div className="table-scroll"><table>
          <thead><tr><th>#</th><th>{t(lang, 'supplier')}</th><th>{t(lang, 'invoice')}</th><th>{t(lang, 'medicines')}</th><th>{t(lang, 'date')}</th><th>{t(lang, 'total')}</th></tr></thead>
          <tbody>{shown.map((r, i) => (<tr key={i}><td>{shown.length - i}</td><td><button type="button" className="link-btn" onClick={() => setDialog(r.supplier_name || '')}>{r.supplier_name || ''}</button></td><td>{r.invoice_no}</td><td style={{ whiteSpace: 'normal' }}>{r.medicines_list || ''}</td><td>{String(r.purchase_date).slice(0, 10)}</td><td>{fmt(r.total_amount)}</td></tr>))}</tbody>
          <tfoot><tr><td colSpan={5} style={{ textAlign: 'end', fontWeight: 700 }}>{t(lang, 'total')}</td><td style={{ fontWeight: 700 }}>{fmt(shown.reduce((a, r) => a + Number(r.total_amount || 0), 0))}</td></tr></tfoot>
        </table></div>
      </div>
      {dialog && (
        <div className="modal-overlay" onClick={() => setDialog('')}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3>🧾 {dialog}</h3><span><button type="button" onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write('<html><head><title>' + dialog + '</title><style>table{border-collapse:collapse;width:100%;font-family:sans-serif}th,td{border:1px solid #999;padding:6px}th{background:#7c3aed;color:#fff}</style></head><body><h2>' + dialog + '</h2>' + (document.querySelector('.modal-box table')?.outerHTML || '') + '</body></html>'); w.document.close(); w.focus(); w.print(); } }}>🖨️ Print</button> <button type="button" onClick={() => setDialog('')}>✕</button></span></div>
            <div className="table-scroll"><table>
              <thead><tr><th>#</th><th>{t(lang, 'invoice')}</th><th>{t(lang, 'medicines')}</th><th>{t(lang, 'date')}</th><th>{t(lang, 'total')}</th></tr></thead>
              <tbody>{shown.filter((r) => r.supplier_name === dialog).map((r, i, arr) => (<tr key={i}><td>{arr.length - i}</td><td>{r.invoice_no}</td><td style={{ whiteSpace: 'normal' }}>{r.medicines_list || ''}</td><td>{String(r.purchase_date).slice(0, 10)}</td><td>{fmt(r.total_amount)}</td></tr>))}</tbody>
              <tfoot><tr><td colSpan={4} style={{ textAlign: 'end', fontWeight: 700 }}>{t(lang, 'total')}</td><td style={{ fontWeight: 700 }}>{fmt(shown.filter((r) => r.supplier_name === dialog).reduce((a, r) => a + Number(r.total_amount || 0), 0))}</td></tr></tfoot>
            </table></div>
          </div>
        </div>
      )}
    </>
  );
}

function CustomerBillsPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<{ invoice_no: string; customer_name: string; sale_date: string; net_total: number; medicines_list: string; voided: number }[]>([]);
  const [q, setQ] = useState('');
  const [range, setRange] = useState('all');
  const [day, setDay] = useState('');
  const [dayTo, setDayTo] = useState('');
  const [dialog, setDialog] = useState('');
  useEffect(() => { api.get('/sales').then((d) => setRows((d.sales || []).filter((r: { voided: number }) => r.voided !== 1))).catch(() => {}); }, []);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kabul' });
  const shown = rows.filter((r) => {
    const d = String(r.sale_date).slice(0, 10);
    if (range === 'today' && d !== today) return false;
    if (range === 'month' && d.slice(0, 7) !== today.slice(0, 7)) return false;
    if (range === 'year' && d.slice(0, 4) !== today.slice(0, 4)) return false;
    if (day && d < day) return false;
    if (dayTo && d > dayTo) return false;
    return !q.trim() || `${r.invoice_no} ${r.customer_name || ''} ${r.medicines_list || ''}`.toLowerCase().includes(q.trim().toLowerCase());
  });
  return (
    <>
      <div className="dash-head"><h2>🧾 {t(lang, 'customerBills')}</h2></div>
      <div className="panel">
        <div className="list-toolbar">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, 'searchBillsPh')} />
          <span className="toolbar-btns">
            <button type="button" className={range === 'all' ? 'btn-save' : ''} onClick={() => setRange('all')}>{t(lang, 'allBills')}</button>
            <button type="button" className={range === 'today' ? 'btn-save' : ''} onClick={() => setRange('today')}>{t(lang, 'todayBills')}</button>
            <button type="button" className={range === 'month' ? 'btn-save' : ''} onClick={() => setRange('month')}>{t(lang, 'monthBills')}</button>
            <button type="button" className={range === 'year' ? 'btn-save' : ''} onClick={() => setRange('year')}>{t(lang, 'yearBills')}</button>
            <label>{t(lang, 'fromDate')} <input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label><label>{t(lang, 'toDate')} <input type="date" value={dayTo} onChange={(e) => setDayTo(e.target.value)} /></label>
          </span>
        </div>
        <div className="table-scroll"><table>
          <thead><tr><th>#</th><th>{t(lang, 'customer')}</th><th>{t(lang, 'invoice')}</th><th>{t(lang, 'medicines')}</th><th>{t(lang, 'date')}</th><th>{t(lang, 'total')}</th></tr></thead>
          <tbody>{shown.map((r, i) => (<tr key={i}><td>{shown.length - i}</td><td><button type="button" className="link-btn" onClick={() => setDialog(r.customer_name || t(lang, 'walkIn'))}>{r.customer_name || t(lang, 'walkIn')}</button></td><td>{r.invoice_no}</td><td style={{ whiteSpace: 'normal' }}>{r.medicines_list || ''}</td><td>{String(r.sale_date).slice(0, 10)}</td><td>{fmt(r.net_total)}</td></tr>))}</tbody>
          <tfoot><tr><td colSpan={5} style={{ textAlign: 'end', fontWeight: 700 }}>{t(lang, 'total')}</td><td style={{ fontWeight: 700 }}>{fmt(shown.reduce((a, r) => a + Number(r.net_total || 0), 0))}</td></tr></tfoot>
        </table></div>
      </div>
      {dialog && (
        <div className="modal-overlay" onClick={() => setDialog('')}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h3>🧾 {dialog}</h3><span><button type="button" onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write('<html><head><title>' + dialog + '</title><style>table{border-collapse:collapse;width:100%;font-family:sans-serif}th,td{border:1px solid #999;padding:6px}th{background:#7c3aed;color:#fff}</style></head><body><h2>' + dialog + '</h2>' + (document.querySelector('.modal-box table')?.outerHTML || '') + '</body></html>'); w.document.close(); w.focus(); w.print(); } }}>🖨️ Print</button> <button type="button" onClick={() => setDialog('')}>✕</button></span></div>
            <div className="table-scroll"><table>
              <thead><tr><th>#</th><th>{t(lang, 'invoice')}</th><th>{t(lang, 'medicines')}</th><th>{t(lang, 'date')}</th><th>{t(lang, 'total')}</th></tr></thead>
              <tbody>{shown.filter((r) => (r.customer_name || t(lang, 'walkIn')) === dialog).map((r, i, arr) => (<tr key={i}><td>{arr.length - i}</td><td>{r.invoice_no}</td><td style={{ whiteSpace: 'normal' }}>{r.medicines_list || ''}</td><td>{String(r.sale_date).slice(0, 10)}</td><td>{fmt(r.net_total)}</td></tr>))}</tbody>
              <tfoot><tr><td colSpan={4} style={{ textAlign: 'end', fontWeight: 700 }}>{t(lang, 'total')}</td><td style={{ fontWeight: 700 }}>{fmt(shown.filter((r) => (r.customer_name || t(lang, 'walkIn')) === dialog).reduce((a, r) => a + Number(r.net_total || 0), 0))}</td></tr></tfoot>
            </table></div>
          </div>
        </div>
      )}
    </>
  );
}

function ExpensesPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<{ id: string; title: string; category: string; amount: number; expense_date: string }[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const load = () => { api.get('/expenses').then((d) => setRows(d.expenses || [])).catch(() => {}); };
  useEffect(load, []);
  const [err, setErr] = useState('');
  const [editId, setEditId] = useState('');
  const [range, setRange] = useState<'all' | 'today' | 'month' | 'year'>('all');
  const [yearSel, setYearSel] = useState(new Date().getFullYear());
  const todayStr = new Date().toISOString().slice(0, 10);
  const shown = rows.filter((r) => { const d = String(r.expense_date).slice(0, 10); if (range === 'today') return d === todayStr; if (range === 'month') return d.slice(0, 7) === todayStr.slice(0, 7); if (range === 'year') return d.slice(0, 4) === String(yearSel); return true; });
  const add = async () => {
    try { if (editId) await api.put(`/expenses/${editId}`, { title, category, amount: Number(amount), expense_date: date }); else await api.post('/expenses', { title, category, amount: Number(amount), expense_date: date }); setErr(''); setEditId(''); setTitle(''); setCategory(''); setAmount(''); load(); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Error'); }
  };
  return (
    <>
      <div className="dash-head"><h2>💸 {t(lang, 'expenses')}</h2></div>
      <div className="panel">
        <div className="form-grid">
          <div className="field"><label>{t(lang, 'expenseTitle')}</label><input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>{t(lang, 'category')}</label><input value={category} onChange={(e) => setCategory(e.target.value)} /></div>
          <div className="field"><label>{t(lang, 'amount')}</label><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="field"><label>{t(lang, 'date')}</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <button type="button" className="btn-save" onClick={add}>{t(lang, 'addExpense')}</button>
        <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
          <button type="button" style={{ padding: '4px 10px', fontSize: 12, borderRadius: 999 }} className={range === 'all' ? 'btn-save' : ''} onClick={() => setRange('all')}>{t(lang, 'allExpenses')}</button>
          <button type="button" style={{ padding: '4px 10px', fontSize: 12, borderRadius: 999 }} className={range === 'today' ? 'btn-save' : ''} onClick={() => setRange('today')}>{t(lang, 'todayExpenses')}</button>
          <button type="button" style={{ padding: '4px 10px', fontSize: 12, borderRadius: 999 }} className={range === 'month' ? 'btn-save' : ''} onClick={() => setRange('month')}>{t(lang, 'monthExpenses')}</button>
          <button type="button" style={{ padding: '4px 10px', fontSize: 12, borderRadius: 999 }} className={range === 'year' ? 'btn-save' : ''} onClick={() => setRange('year')}>{t(lang, 'yearExpenses')}</button><select value={yearSel} onChange={(e) => { setYearSel(Number(e.target.value)); setRange('year'); }}>{[...new Set(rows.map((r) => Number(String(r.expense_date).slice(0, 4))))].sort((a, b) => b - a).map((y) => <option key={y} value={y}>{y}</option>)}</select>
        </div>{err && <p className="error">{err}</p>}
        <div className="table-scroll" style={{ marginTop: 14 }}><table>
          <thead><tr><th>#</th><th>{t(lang, 'expenseTitle')}</th><th>{t(lang, 'category')}</th><th>{t(lang, 'date')}</th><th>{t(lang, 'amount')}</th><th></th></tr></thead>
          <tbody>{shown.map((r, i) => (<tr key={r.id}><td>{shown.length - i}</td><td>{r.title}</td><td>{r.category || ''}</td><td>{String(r.expense_date).slice(0, 10)}</td><td>{fmt(r.amount)}</td><td><button type="button" className="btn-edit" onClick={() => { setEditId(r.id); setTitle(r.title); setCategory(r.category || ''); setAmount(String(r.amount)); setDate(String(r.expense_date).slice(0, 10)); }}>{'✏️'}</button> <button type="button" className="btn-danger" onClick={async () => { await api.del(`/expenses/${r.id}`); load(); }}>{'🗑️'}</button></td></tr>))}</tbody>
          <tfoot><tr><td colSpan={4} style={{ textAlign: 'end', fontWeight: 700 }}>{t(lang, 'total')}</td><td style={{ fontWeight: 700 }}>{fmt(shown.reduce((a, r) => a + Number(r.amount || 0), 0))}</td><td></td></tr></tfoot>
        </table></div>
      </div>
    </>
  );
}

function RejectedPage({ lang, approved }: { lang: Lang; approved?: boolean }) {
  const [rows, setRows] = useState<{ invoice_no: string; customer_name: string; sale_date: string; net_total: number; medicines_list: string }[]>([]);
  const [q, setQ] = useState('');
  const [pg, setPg] = useState(0);
  const [per, setPer] = useState(10);
  const filtered = rows.filter((r) => !q.trim() || `${r.invoice_no} ${r.customer_name || ''} ${r.medicines_list || ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = filtered.slice(pg * per, pg * per + per);
  useEffect(() => {
    api.get('/sales').then((d) => setRows((d.sales || []).filter((r: { voided: number }) => approved ? Number(r.voided) !== 1 : Number(r.voided) === 1))).catch(() => {});
  }, []);
  return (
    <>
      <div className="dash-head"><h2>⊗ {t(lang, approved ? 'approvedTransactions' : 'rejectedTransactions')}</h2></div>
      <div className="panel">
        <div className="list-toolbar">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t(lang, 'searchBillsPh')} />
          <span className="toolbar-btns">
            <select value={per} onChange={(e) => { setPer(Number(e.target.value)); setPg(0); }}><option>10</option><option>30</option><option>50</option><option>100</option></select>
            <button type="button" title="Print" onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write('<html><head><title>Transactions</title><style>table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:6px;text-align:left}</style></head><body><h2>' + t(lang, approved ? 'approvedTransactions' : 'rejectedTransactions') + '</h2><table><tr><th>#</th><th>Section</th><th>Details</th></tr>' + shown.map((r, i) => '<tr><td>' + (i + 1) + '</td><td>Sales</td><td>' + r.invoice_no + ' | ' + (r.customer_name || '') + ' | ' + (r.medicines_list || '') + ' | ' + r.net_total + '</td></tr>').join('') + '</table></body></html>'); w.document.close(); w.print(); } }}>🖨️</button>
            <button type="button" title="PDF" onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write('<html><body><h2>' + t(lang, approved ? 'approvedTransactions' : 'rejectedTransactions') + '</h2>' + shown.map((r) => '<p>' + r.invoice_no + ' | ' + (r.customer_name || '') + ' | ' + r.net_total + '</p>').join('') + '</body></html>'); w.document.close(); w.print(); } }}>📄</button>
            <button type="button" title="Excel" onClick={() => { const csv = shown.map((r) => [r.invoice_no, r.customer_name || '', r.medicines_list || '', r.net_total].join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'transactions.csv'; a.click(); }}>📊</button>
            <button type="button" title="Copy" onClick={() => navigator.clipboard?.writeText(shown.map((r) => `${r.invoice_no} ${r.customer_name || ''} ${r.net_total}`).join('\n'))}>📋</button>
          </span>
        </div>
        <div className="table-scroll">
        <table>
          <thead><tr><th>#</th><th>{t(lang, 'sectionCol')}</th><th>{t(lang, 'detailsCol')}</th><th>{t(lang, 'actionCol')}</th></tr></thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={i}><td>{shown.length - i}</td><td>{t(lang, 'sales')}</td><td style={{ whiteSpace: 'normal' }}>{t(lang, 'billDate')}: {String(r.sale_date).slice(0, 10)} | {t(lang, 'billNo')}: {r.invoice_no} | {t(lang, 'customerName')}: {r.customer_name || ''} | {t(lang, 'itemName')}: {r.medicines_list || ''} | {t(lang, 'totalAmount')}: {fmt(r.net_total)}</td><td></td></tr>
            ))}
              {shown.length === 0 && <tr><td colSpan={4} style={{ textAlign: 'center' }}>{t(lang, 'noRecords')}</td></tr>}
          </tbody>
        </table>
        </div>
        <div className="list-footer">
          <span>{filtered.length} {t(lang, 'recordsShown')}</span>
          <span className="pager"><button type="button" onClick={() => setPg(0)}>{t(lang, 'firstPage')}</button><button type="button" onClick={() => setPg(Math.max(0, pg - 1))}>»</button><button type="button" onClick={() => setPg(Math.min(Math.max(0, Math.ceil(filtered.length / per) - 1), pg + 1))}>«</button><button type="button" onClick={() => setPg(Math.max(0, Math.ceil(filtered.length / per) - 1))}>{t(lang, 'lastPage')}</button></span>
        </div>
      </div>
    </>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => (getToken() ? loadUser() : null));
  const [lang, setLangState] = useState<Lang>(loadLang);
  const [page, setPage] = useState<Page>('dashboard');
  const [prefillBarcode, setPrefillBarcode] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('pharmacy_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pharmacy_theme', theme);
    } catch {
      /* Storage unavailable — the theme still applies for this session. */
    }
  }, [theme]);
  // On phones the menu hides behind a ☰ button; on desktop it is always open.
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [txOpen, setTxOpen] = useState(false);
  const [salesOpen, setSalesOpen] = useState(false);
  const [custOpen, setCustOpen] = useState(false);
  const [purOpen, setPurOpen] = useState(false);
  const [medOpen, setMedOpen] = useState(false);
  const [setOpen, setSetOpen] = useState(false);
  const [billsOpen, setBillsOpen] = useState(false);
  const closeMenus = () => { setTxOpen(false); setSalesOpen(false); setCustOpen(false); setPurOpen(false); setMedOpen(false); setSetOpen(false); setBillsOpen(false); };
  useEffect(() => { const h = () => closeMenus(); document.addEventListener('click', h); return () => document.removeEventListener('click', h); }, []);
  const [setSection, setSetSection] = useState('password');
  useEffect(() => {
    const hide = () => setTxOpen(false);
    document.addEventListener('click', hide);
    return () => document.removeEventListener('click', hide);
  }, []);
  // The approval notification: whether this user is the Main Branch
  // admin, and how many items wait in the queue. Only admins load it;
  // a failed load simply hides the badge until approvals are installed.
  const [approvalInfo, setApprovalInfo] = useState<{ isMainAdmin: boolean; counts: ApprovalCounts } | null>(null);
  const [notifCount, setNotifCount] = useState(0);
  const loadApprovalInfo = async () => {
    try {
      const data = await api.get('/approvals/counts');
      setApprovalInfo({ isMainAdmin: !!data.is_main_admin, counts: data.counts as ApprovalCounts });
    } catch {
      // The counts call failed — do not silently hide the Approvals menu
      // from the Main admin. Derive it from role + branch instead: the
      // Main Branch is the oldest branch, and the branches list comes
      // back oldest first, so its first row names it.
      try {
        const data = await api.get('/branches');
        const branches = (data.branches as { id: string }[]) || [];
        const mainId = branches.length > 0 ? branches[0].id : '';
        setApprovalInfo({
          isMainAdmin: user?.role === 'admin' && !!mainId && user?.branch_id === mainId,
          counts: { medicines: 0, purchases: 0, days: 0, total: 0 },
        });
      } catch {
        setApprovalInfo(null);
      }
    }
  };
  useEffect(() => {
    if (user && user.role !== 'cashier') {
      Promise.all([api.get('/stock/expiring').catch(() => null), api.get('/stock').catch(() => null)])
        .then(([exp, stockRes]) => {
          const expiring = Array.isArray(exp?.batches) ? exp.batches.length : 0;
          const low = Array.isArray(stockRes?.stock)
            ? stockRes.stock.filter((r: { total_quantity: number; min_stock: number }) => Number(r.total_quantity) <= Number(r.min_stock)).length
            : 0;
          setNotifCount(expiring + low);
        })
        .catch(() => setNotifCount(0));
    } else setNotifCount(0);
    if (user && user.role === 'admin') loadApprovalInfo();
    else setApprovalInfo(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  // From the till: a scanned barcode the system does not know opens the
  // Medicines page with the add form already carrying that barcode.
  const goAddMedicine = (barcode: string) => {
    setPrefillBarcode(barcode);
    setPage('medicines');
  };

  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem(LANG_KEY, l);
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    // html carries the language direction: in Pashto the page scrollbar
    // stays on the LEFT (his choice) — only the menu scrollbar is forced
    // to the right (see styles.css).
    document.documentElement.dir = dirFor(lang);
  }, [lang]);

  const logout = () => {
    setToken(null);
    sessionStorage.removeItem(USER_KEY);
    setUser(null);
  };

  // A 401 from any API call means the stored token is dead (e.g. the
  // user was deactivated mid-session): api.ts fires this event, and the
  // session is dropped here so the login screen comes back instead of
  // leaving the user "logged in" with raw errors. One listener, not a
  // 401 check in every page.
  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('pharmacy-unauthorized', onUnauthorized);
    return () => window.removeEventListener('pharmacy-unauthorized', onUnauthorized);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) {
    return (
      <Login
        lang={lang}
        setLang={setLang}
        onLogin={(u, token) => {
          setToken(token);
          sessionStorage.setItem(USER_KEY, JSON.stringify(u));
          if (u.language === 'en' || u.language === 'fa' || u.language === 'ps') {
            setLang(u.language as Lang);
          }
          setUser(u);
        }}
      />
    );
  }

  // Sections each role may open. The server enforces the same rules on
  // every route, so hiding a menu item is never the only protection.
  const allowedPages: Page[] =
    user.role === 'cashier'
      ? ['dashboard', 'sales', 'customers', 'settings', 'backup', 'whatsapp', 'rejected', 'approved', 'companyBills', 'customerBills', 'expenses']
      : user.role === 'pharmacist'
        ? ['dashboard', 'medicines', 'expiry', 'sales', 'salesReturn', 'customerVoucher', 'addStock', 'purchases', 'purchaseReturn', 'companyVoucher', 'availableStock', 'suppliers', 'reports', 'customers', 'settings', 'backup', 'whatsapp', 'rejected', 'approved', 'companyBills', 'customerBills', 'expenses']
        : ['dashboard', 'medicines', 'expiry', 'sales', 'salesReturn', 'customerVoucher', 'addStock', 'purchases', 'purchaseReturn', 'companyVoucher', 'availableStock', 'suppliers', 'reports', 'customers', 'settings', 'backup', 'approvals', 'whatsapp', 'rejected', 'approved', 'companyBills', 'customerBills', 'expenses'];
  // Menu order: daily work first, then stock, buying, people, analysis,
  // and the system sections (backup, settings) last.
  const allMenu: { key: Page; label: string; icon: string }[] = [
    { key: 'dashboard', label: t(lang, 'dashboard'), icon: '🏠' },
    { key: 'sales', label: t(lang, 'saleInvoice'), icon: '🧾' },
    { key: 'salesReturn', label: t(lang, 'salesReturn'), icon: '↩️' },
    { key: 'customers', label: t(lang, 'customers'), icon: '👥' },
    { key: 'customerVoucher', label: t(lang, 'customerVoucher'), icon: '🧾' },
    { key: 'medicines', label: t(lang, 'medicines'), icon: '💊' },
    { key: 'expiry', label: t(lang, 'expiryDates'), icon: '📅' },
    { key: 'addStock', label: t(lang, 'addStock'), icon: '➕' },
    { key: 'purchases', label: t(lang, 'purchaseStock'), icon: '📦' },
    { key: 'purchaseReturn', label: t(lang, 'purchaseReturn'), icon: '↩️' },
    { key: 'companyVoucher', label: t(lang, 'companyVoucher'), icon: '🧾' },
    { key: 'availableStock', label: t(lang, 'availableStockReport'), icon: '📋' },
    { key: 'suppliers', label: t(lang, 'suppliers'), icon: '🚚' },
    { key: 'reports', label: t(lang, 'reports'), icon: '📊' },
    { key: 'expenses', label: t(lang, 'expenses'), icon: '💸' },
    { key: 'whatsapp', label: t(lang, 'whatsapp'), icon: '📲' },
    { key: 'settings', label: t(lang, 'settings'), icon: '⚙️' },
  ];
  // The Approvals section is the Main Branch admin's alone — the menu
  // item appears only for that user (the server enforces the same rule).
  const menu = allMenu.filter((m) => allowedPages.includes(m.key));
  const visiblePage = allowedPages.includes(page) ? page : 'dashboard';

  return (
    <div className={`app${collapsed ? ' collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand"><img className="brand-logo" src="/hemat-logo.png" alt="Hemat Software House" /></div>
          <button className="menu-toggle" type="button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">
            <span className="menu-bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </button>
        </div>
        <div className={`menu-body${menuOpen ? ' open' : ''}`}>
          <button className="menu-collapse" type="button" onClick={() => setMenuOpen(false)} aria-label={t(lang, 'menuClose')}>
            <span className="menu-collapse-arrow" aria-hidden="true">▲</span>
            {t(lang, 'menuClose')}
          </button>
          {menu.slice(0, 1).map((m) => (
            <button key={m.key} className={`nav${visiblePage === m.key ? ' active' : ''}`} onClick={() => { setPage(m.key); setMenuOpen(false); }}>
              <span className="nav-icon">{m.icon}</span>
              <span className="nav-label">{m.label}</span>
            </button>
          ))}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !txOpen; closeMenus(); setTxOpen(v); }}>
            <span className="nav-icon">🕐</span>
            <span className="nav-label">{t(lang, 'transactionsManagement')}</span>
            <span className="nav-label">{txOpen ? '⌄' : '›'}</span>
          </button>
          {txOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setPage('approvals'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'unapprovedTransactions')}</span></button>
              <button className="nav sub" onClick={() => { setPage('approved'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'approvedTransactions')}</span></button>
              <button className="nav sub" onClick={() => { setPage('rejected'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'rejectedTransactions')}</span></button>
            </div>
          )}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !salesOpen; closeMenus(); setSalesOpen(v); }}>
            <span className="nav-icon">🧾</span>
            <span className="nav-label">{t(lang, 'sales')}</span>
            <span className="nav-label">{salesOpen ? '⌄' : '›'}</span>
          </button>
          {salesOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setPage('sales'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'saleInvoice')}</span></button>
              <button className="nav sub" onClick={() => { setPage('salesReturn'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'salesReturn')}</span></button>
            </div>
          )}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !custOpen; closeMenus(); setCustOpen(v); }}>
            <span className="nav-icon">👥</span>
            <span className="nav-label">{t(lang, 'customers')}</span>
            <span className="nav-label">{custOpen ? '⌄' : '›'}</span>
          </button>
          {custOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setPage('customers'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'customers')}</span></button>
              <button className="nav sub" onClick={() => { setPage('customerVoucher'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'customerVoucher')}</span></button>
            </div>
          )}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !purOpen; closeMenus(); setPurOpen(v); }}>
            <span className="nav-icon">📦</span>
            <span className="nav-label">{t(lang, 'purchasesGroup')}</span>
            <span className="nav-label">{purOpen ? '⌄' : '›'}</span>
          </button>
          {purOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setPage('purchases'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'purchaseStock')}</span></button>
              <button className="nav sub" onClick={() => { setPage('purchaseReturn'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'purchaseReturn')}</span></button>
              <button className="nav sub" onClick={() => { setPage('companyVoucher'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'companyVoucher')}</span></button>
              <button className="nav sub" onClick={() => { setPage('suppliers'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'suppliers')}</span></button>
            </div>
          )}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !medOpen; closeMenus(); setMedOpen(v); }}>
            <span className="nav-icon">💊</span>
            <span className="nav-label">{t(lang, 'medicines')}</span>
            <span className="nav-label">{medOpen ? '⌄' : '›'}</span>
          </button>
          {medOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setPage('medicines'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'medicines')}</span></button>
            </div>
          )}
          {menu.slice(1).filter((m) => !['sales','salesReturn','customers','customerVoucher','purchases','purchaseReturn','settings','medicines','addStock','companyVoucher','suppliers'].includes(m.key)).map((m) => (
            <button
              key={m.key}
              className={`nav${visiblePage === m.key ? ' active' : ''}`}
              onClick={() => {
                setPage(m.key);
                setMenuOpen(false);
              }}
            >
              <span className="nav-icon">{m.icon}</span>
              <span className="nav-label">{m.label}</span>
            </button>
          ))}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !billsOpen; closeMenus(); setBillsOpen(v); }}>
            <span className="nav-icon">🧾</span>
            <span className="nav-label">{t(lang, 'billsGroup')}</span>
            <span className="nav-label">{billsOpen ? '⌄' : '›'}</span>
          </button>
          {billsOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setPage('companyBills'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'companyBills')}</span></button>
              <button className="nav sub" onClick={() => { setPage('customerBills'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'customerBills')}</span></button>
            </div>
          )}
          <button className="nav" onClick={(e) => { e.stopPropagation(); const v = !setOpen; closeMenus(); setSetOpen(v); }}>
            <span className="nav-icon">⚙️</span>
            <span className="nav-label">{t(lang, 'settings')}</span>
            <span className="nav-label">{setOpen ? '⌄' : '›'}</span>
          </button>
          {setOpen && (
            <div className="submenu">
              <button className="nav sub" onClick={() => { setSetSection('password'); setPage('settings'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'myPassword')}</span></button>
              <button className="nav sub" onClick={() => { setSetSection('branch'); setPage('settings'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'branchDetails')}</span></button>
              <button className="nav sub" onClick={() => { setSetSection('users'); setPage('settings'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'usersSection')}</span></button>
              <button className="nav sub" onClick={() => { setSetSection('audit'); setPage('settings'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'auditSection')}</span></button>
              <button className="nav sub" onClick={() => { setPage('backup'); setMenuOpen(false); }}><span className="nav-label">- {t(lang, 'backup')}</span></button>
            </div>
          )}
          <div className="spacer" />
          <div className="user-box">
            👤 {user.full_name}
            <br />
            <span className="muted">{user.username} · {user.role}</span>
          </div>
          <button className="logout" onClick={logout}>
            🚪 {t(lang, 'logout')}
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="workspace-topbar">
          <button type="button" className="notif-bell collapse-arrow" onClick={() => setCollapsed(!collapsed)} title="Menu" aria-label="Menu">{collapsed ? (lang === 'en' ? '›' : '‹') : '☰'}</button>
          <div className="workspace-context">
            <span className="workspace-context-mark" aria-hidden="true">ه</span>
            <div className="workspace-context-copy">
              <strong>{t(lang, 'appName')}</strong>
              <span>HPMS</span>
            </div>
          </div>
          <div className="workspace-topbar-actions">
            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title={t(lang, theme === 'light' ? 'themeDark' : 'themeLight')}
              aria-label={t(lang, theme === 'light' ? 'themeDark' : 'themeLight')}
            >
              {theme === 'light' ? '🌙' : '☀️'}
            </button>
            <button type="button" className="notif-bell" title="Fullscreen" aria-label="Fullscreen" onClick={() => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {}); }}>⛶</button>
            <LangMenu lang={lang} setLang={setLang} />
            <GlobalSearch lang={lang} onNavigate={setPage} />
            {user.role !== 'cashier' && <LowStockMenu lang={lang} onNavigate={setPage} />}
            {user.role !== 'cashier' && <ExpiryMenu lang={lang} onNavigate={setPage} />}
            {user.role !== 'cashier' && <RejectedMenu lang={lang} onNavigate={setPage} />}
            {approvalInfo?.isMainAdmin && <ApprovalsMenu lang={lang} count={approvalInfo.counts.total} onNavigate={setPage} variant="unapproved" />}
            <div className="workspace-date"><span aria-hidden="true">📅</span>{todayStr()}</div>
            <div className="workspace-profile">
              <span className="workspace-avatar">{user.full_name.trim().charAt(0).toLocaleUpperCase()}</span>
              <span className="workspace-profile-copy">
                <strong>{user.full_name}</strong>
                <small>{user.role}</small>
              </span>
            </div>
          </div>
        </header>
        {visiblePage === 'dashboard' && <Dashboard lang={lang} userName={user.full_name} role={user.role} onNavigate={setPage} approvalInfo={approvalInfo} />}
        {visiblePage === 'rejected' && <RejectedPage lang={lang} />}
        {visiblePage === 'approved' && <RejectedPage lang={lang} approved />}
        {visiblePage === 'companyBills' && <CompanyBillsPage lang={lang} />}
        {visiblePage === 'customerBills' && <CustomerBillsPage lang={lang} />}
        {visiblePage === 'expenses' && <ExpensesPage lang={lang} />}
        {visiblePage === 'approvals' && <ApprovalsPage lang={lang} onChanged={loadApprovalInfo} />}
        {visiblePage === 'medicines' && <Medicines lang={lang} prefillBarcode={prefillBarcode} onPrefillConsumed={() => setPrefillBarcode('')} />}
        {visiblePage === 'expiry' && <ExpiryPage lang={lang} />}
        {visiblePage === 'sales' && <SalesPage lang={lang} role={user.role} onAddMedicine={goAddMedicine} />}
        {visiblePage === 'salesReturn' && <SalesReturnPage lang={lang} />}
        {visiblePage === 'addStock' && <AddStockPage lang={lang} />}
        {visiblePage === 'purchases' && <PurchasesPage lang={lang} />}
        {visiblePage === 'purchaseReturn' && <PurchaseReturnPage lang={lang} />}
        {visiblePage === 'suppliers' && <SuppliersPage lang={lang} />}
        {visiblePage === 'reports' && <ReportsPage lang={lang} role={user.role} isMainAdmin={approvalInfo?.isMainAdmin ?? false} />}
        {visiblePage === 'whatsapp' && <WhatsAppPage lang={lang} isMainAdmin={approvalInfo?.isMainAdmin ?? false} />}
        {visiblePage === 'customers' && <CustomersPage lang={lang} role={user.role} />}
        {visiblePage === 'customerVoucher' && <CustomerVoucherPage lang={lang} />}
        {visiblePage === 'companyVoucher' && <CompanyVoucherPage lang={lang} />}
        {visiblePage === 'availableStock' && <AvailableStockPage lang={lang} />}
        {visiblePage === 'backup' && <BackupPage lang={lang} isAdmin={user.role === 'admin'} onLogout={logout} />}
        {visiblePage === 'settings' && <SettingsPage lang={lang} user={user} setLang={setLang} isMainAdmin={approvalInfo?.isMainAdmin ?? false} section={setSection} />}
        {page !== 'dashboard' && page !== 'medicines' && page !== 'expiry' && page !== 'sales' && page !== 'salesReturn' && page !== 'addStock' && page !== 'purchases' && page !== 'purchaseReturn' && page !== 'suppliers' && page !== 'reports' && page !== 'customers' && page !== 'customerVoucher' && page !== 'companyVoucher' && page !== 'availableStock' && page !== 'backup' && page !== 'settings' && page !== 'approvals' && page !== 'rejected' && page !== 'approved' && page !== 'companyBills' && page !== 'customerBills' && page !== 'expenses' && page !== 'whatsapp' && (
          <>
            <h2>{menu.find((m) => m.key === page)?.label}</h2>
            <div className="panel">
              <p className="muted" style={{ fontSize: 15 }}>
                🚧 {t(lang, 'comingSoon')}
              </p>
            </div>
          </>
        )}
        <footer className="app-footer">
          <span>© {new Date().getFullYear()} Hemat Software House</span>
          <span>{t(lang, 'footerCredit')}</span>
        </footer>
      </main>
    </div>
  );
}

function Login({
  lang,
  setLang,
  onLogin,
}: {
  lang: Lang;
  setLang: (l: Lang) => void;
  onLogin: (user: User, token: string) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [capsOn, setCapsOn] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  // In the Android app the computer's address must be entered once (the
  // WebView's own host is the phone itself). On the desktop this field is
  // never shown and nothing is stored.
  const [serverHost, setServerHostState] = useState(getStoredServerHost());

  // Caps Lock changes the password silently — warn the moment it is on.
  const checkCaps = (e: React.KeyboardEvent) => {
    const on = e.getModifierState?.('CapsLock');
    if (typeof on === 'boolean') setCapsOn(on);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isNativeApp()) setServerHost(serverHost);
      const data = await api.post('/auth/login', { username, password }, false);
      onLogin(data.user as User, data.token as string);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setError(
        msg === 'Invalid username or password'
          ? t(lang, 'loginFailed')
          : msg === 'Failed to fetch'
            ? t(lang, 'serverDown')
            : msg || t(lang, 'loginFailed')
      );
      setShakeKey((k) => k + 1);
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-logo">ه</div>
        <h1>{t(lang, 'appName')}</h1>
        <p className="login-tagline">{t(lang, 'loginTagline')}</p>
        {isNativeApp() && (
          <>
            <label htmlFor="serverHost">{t(lang, 'serverAddress')}</label>
            <div className="field-icon">
              <span className="field-icon-mark">🖥️</span>
              <input
                id="serverHost"
                value={serverHost}
                onChange={(e) => setServerHostState(e.target.value)}
                placeholder="192.168.1.5"
                autoComplete="off"
                required
              />
            </div>
            <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>
              {t(lang, 'serverAddressHint')}
            </p>
          </>
        )}
        <label htmlFor="username">{t(lang, 'username')}</label>
        <div className="field-icon">
          <span className="field-icon-mark">👤</span>
          <input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </div>
        <label htmlFor="password">{t(lang, 'password')}</label>
        <div className="field-icon has-eye">
          <span className="field-icon-mark">🔒</span>
          <input
            id="password"
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={checkCaps}
            onKeyUp={checkCaps}
            onBlur={() => setCapsOn(false)}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className="pw-eye"
            onClick={() => setShowPw(!showPw)}
            title={t(lang, 'showPassword')}
            aria-label={t(lang, 'showPassword')}
          >
            {showPw ? '🙈' : '👁️'}
          </button>
        </div>
        {capsOn && <div className="caps-warn">⚠️ {t(lang, 'capsLock')}</div>}
        {error && (
          <div key={shakeKey} className="error-box shake">
            ⚠️ {error}
          </div>
        )}
        <button className="btn-primary" type="submit" disabled={busy}>
          {busy ? (
            <>
              <span className="spinner" /> {t(lang, 'loading')}
            </>
          ) : (
            <>🔒 {t(lang, 'login')}</>
          )}
        </button>
        <p className="login-foot">{t(lang, 'loginFooter')}</p>
      </form>
    </div>
  );
}

// Full weekday names for the dashboard week chart (index 0 = Sunday,
// matching Date.getDay()). Friday (جمعه) is in the list because the
// week now includes it when the pharmacy opens and sells on Friday.
const WEEKDAY_NAMES: Record<Lang, string[]> = {
  ps: ['یکشنبه', 'دوشنبه', 'سه شنبه', 'چهارشنبه', 'پنج شنبه', 'جمعه', 'شنبه'],
  fa: ['یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه', 'شنبه'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

function daysAgoStr(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The current week as YYYY-MM-DD days: Saturday through today,
// never past Friday. On Friday this returns the seven days of the
// current week (Saturday–Friday).
function workWeekDays(): string[] {
  const start = new Date(`${weekStartStr()}T00:00:00`);
  const today = new Date(`${todayStr()}T00:00:00`);
  const last = new Date(start);
  last.setDate(last.getDate() + 6);
  const end = today < last ? today : last;
  const pad = (n: number) => String(n).padStart(2, '0');
  const days: string[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    days.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  }
  return days;
}

function Dashboard({
  lang,
  userName,
  role,
  onNavigate,
  approvalInfo,
}: {
  lang: Lang;
  userName: string;
  role: string;
  onNavigate: (p: Page) => void;
  approvalInfo: { isMainAdmin: boolean; counts: ApprovalCounts } | null;
}) {
  // A cashier sees their own sales only — no profit, no stock value, no
  // chart, and no shortcuts into sections they cannot open.
  const isCashier = role === 'cashier';
  const [summary, setSummary] = useState<Summary | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [weekDays, setWeekDays] = useState<{ label: string; revenue: number; profit: number }[]>([]);
  const [monthPoints, setMonthPoints] = useState<{ label: string; revenue: number; profit: number }[]>([]);
  const [stockTotals, setStockTotals] = useState<{ cost_total: number; sale_value: number } | null>(null);
  const [balances, setBalances] = useState<{ customers: number; companies: number } | null>(null);
  const [recentBills, setRecentBills] = useState<SaleRow[]>([]);
  const [central, setCentral] = useState<{
    branches: { id: string; name: string; closed: boolean; summary: Summary }[];
    totals: Summary;
  } | null>(null);
  // A child branch's review state: entries the boss sent back for
  // correction, and the branch's recent days with their review states.
  const [myBranch, setMyBranch] = useState<{
    medicines: { id: string; name: string; rejection_note: string | null }[];
    purchases: { id: string; invoice_no: string | null; rejection_note: string | null }[];
    days: DayReviewRow[];
  } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [daily, expiring, stockRes] = await Promise.all([
          api.get('/reports/daily'),
          api.get('/stock/expiring'),
          api.get('/stock'),
        ]);
        if (!alive) return;
        setSummary(daily.summary as Summary);
        setBatches(expiring.batches as Batch[]);
        setStock(stockRes.stock as StockRow[]);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Error');
      }
      // The chart and the stock-value card are extras: if either call fails,
      // the rest of the dashboard still shows.
      try {
        const wDays = workWeekDays();
        const [range, yearlyRes, sv, recent, balanceRes, centralRes] = await Promise.all([
          // The week chart and the stock-value card are admin/pharmacist
          // only server-side: a cashier's calls would 403 and the shared
          // error state would paint a spurious "no permission" banner.
          isCashier
            ? Promise.resolve(null)
            : api.get(`/reports/range?from=${wDays[0]}&to=${wDays[wDays.length - 1]}`).catch((err) => {
                if (alive) setError(err instanceof Error ? err.message : 'Error');
                return null;
              }),
          isCashier
            ? Promise.resolve(null)
            : api.get('/reports/yearly').catch(() => null),
          isCashier
            ? Promise.resolve(null)
            : api.get('/reports/stock-value').catch((err) => {
                if (alive) setError(err instanceof Error ? err.message : 'Error');
                return null;
              }),
          api.get('/sales').catch((err) => {
            if (alive) setError(err instanceof Error ? err.message : 'Error');
            return null;
          }),
          isCashier
            ? Promise.resolve(null)
            : Promise.all([
                api.get('/customers').catch(() => null),
                api.get('/suppliers').catch(() => null),
              ]),
          role === 'admin'
            ? api.get('/reports/central').catch((err) => {
                if (alive) setError(err instanceof Error ? err.message : 'Error');
                return null;
              })
            : Promise.resolve(null),
        ]);
        if (!alive) return;
        if (range && Array.isArray(range.days)) {
          const byDay = new Map<string, { revenue: number; profit: number }>(
            range.days.map((d: { day: string; revenue: number; profit: number }) => [
              String(d.day),
              { revenue: Number(d.revenue), profit: Number(d.profit) },
            ])
          );
          const pts: { label: string; revenue: number; profit: number }[] = [];
          for (const ds of wDays) {
            const row = byDay.get(ds) || { revenue: 0, profit: 0 };
            pts.push({
              label: WEEKDAY_NAMES[lang][new Date(`${ds}T00:00:00`).getDay()],
              revenue: row.revenue,
              profit: row.profit,
            });
          }
          setWeekDays(pts);
        }
        if (yearlyRes && Array.isArray(yearlyRes.months)) {
          const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
          const byMonth = new Map(yearlyRes.months.map((m: { month: number; revenue: number; profit: number }) => [Number(m.month), m]));
          setMonthPoints(names.map((label, i) => {
            const m = byMonth.get(i + 1) as { revenue: number; profit: number } | undefined;
            return { label, revenue: Number(m?.revenue || 0), profit: Number(m?.profit || 0) };
          }));
        }
        if (Array.isArray(balanceRes)) {
          const sumDue = (rows: unknown) =>
            Array.isArray(rows)
              ? Math.round(rows.reduce((a: number, r: { due_total?: number }) => a + Number(r.due_total || 0), 0) * 100) / 100
              : 0;
          setBalances({
            customers: sumDue(balanceRes[0]?.customers),
            companies: sumDue(balanceRes[1]?.suppliers),
          });
        }
        if (sv && sv.totals) {
          setStockTotals({
            cost_total: Number(sv.totals.cost_total),
            sale_value: Number(sv.totals.sale_value),
          });
        }
        if (recent && Array.isArray(recent.sales)) {
          setRecentBills((recent.sales as SaleRow[]).slice(0, 5));
        }
        if (centralRes && Array.isArray(centralRes.branches) && centralRes.totals) {
          setCentral({
            branches: centralRes.branches as {
              id: string;
              name: string;
              closed: boolean;
              summary: Summary;
            }[],
            totals: centralRes.totals as Summary,
          });
        }
      } catch {
        // Extras stay hidden; the core dashboard already rendered.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    // Cashiers cannot read /approvals/my-branch (admin/pharmacist only),
    // so do not fetch it for them — the panel below stays hidden and no
    // 403 lands in the error banner. For everyone else a failure is
    // shown instead of swallowed.
    if (isCashier) return;
    let alive = true;
    api
      .get('/approvals/my-branch')
      .then((data) => {
        if (alive) setMyBranch(data as typeof myBranch);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Error');
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resubmitDay = async (branchId: string, date: string) => {
    try {
      await api.post('/approvals/days/resubmit', { branch_id: branchId, date });
      const data = await api.get('/approvals/my-branch');
      setMyBranch(data as typeof myBranch);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const lowStockRows = stock
    .filter((s) => s.low_stock)
    .sort((a, b) => Number(a.total_quantity) - Number(b.total_quantity));
  const lowCount = lowStockRows.length;
  const levelLabel = (level: Batch['level']) =>
    level === 'expired'
      ? t(lang, 'levelExpired')
      : level === 'critical'
        ? t(lang, 'levelCritical')
        : level === 'warning'
          ? t(lang, 'levelWarning')
          : t(lang, 'levelOk');
  const margin =
    summary && summary.revenue !== 0
      ? Math.round((summary.profit / summary.revenue) * 1000) / 10
      : 0;

  return (
    <>
      <div className="dash-head">
        <div>
          <h2>{t(lang, 'dashboard')}</h2>
          <div className="dash-sub">
            {t(lang, 'welcomeBack')}, {userName} 👋
          </div>
        </div>
        <span className="dash-date">📅 {todayStr()}</span>
      </div>
      {error && <div className="error-box">{error}</div>}
      {!summary && !error && <p className="muted">{t(lang, 'loading')}</p>}

      <div className="quick-actions">
        <span className="qa-label">{t(lang, 'quickActions')}</span>
        <button className="btn-primary" onClick={() => onNavigate('sales')}>
          🧾 {t(lang, 'newSale')}
        </button>
        {!isCashier && (
          <>
            <button className="btn-secondary" onClick={() => onNavigate('purchases')}>
              📦 {t(lang, 'newPurchase')}
            </button>
            <button className="btn-secondary" onClick={() => onNavigate('medicines')}>
              💊 {t(lang, 'addMedicine')}
            </button>
            <button className="btn-secondary" onClick={() => onNavigate('reports')}>
              📊 {t(lang, 'viewReports')}
            </button>
          </>
        )}
      </div>

      {approvalInfo?.isMainAdmin && approvalInfo.counts.total > 0 && (
        <div className="panel approval-notice">
          <h3>
            🔔 {t(lang, 'approvals')} <span className="count-badge warn">{approvalInfo.counts.total}</span>
          </h3>
          <p className="muted" style={{ fontSize: 15 }}>
            {t(lang, 'pendingMedicines')}: {fmt(approvalInfo.counts.medicines)} ·{' '}
            {t(lang, 'pendingPurchases')}: {fmt(approvalInfo.counts.purchases)} ·{' '}
            {t(lang, 'pendingDays')}: {fmt(approvalInfo.counts.days)}
          </p>
          <button className="btn-primary" style={{ width: 'auto', marginTop: 0 }} onClick={() => onNavigate('approvals')}>
            {t(lang, 'viewApprovals')}
          </button>
        </div>
      )}

      {myBranch && (myBranch.medicines.length > 0 || myBranch.purchases.length > 0 || myBranch.days.length > 0) && (
        <div className="panel">
          <h3>🔔 {t(lang, 'myBranchReview')}</h3>
          {(myBranch.medicines.length > 0 || myBranch.purchases.length > 0) && (
            <>
              <p style={{ fontWeight: 700, color: '#b91c1c' }}>{t(lang, 'rejectedNeedsFix')}</p>
              <ul style={{ marginTop: 0 }}>
                {myBranch.medicines.map((m) => (
                  <li key={`m-${m.id}`}>
                    💊 {m.name}
                    {m.rejection_note && (
                      <span className="note-text"> — {t(lang, 'reviewNote')}: {m.rejection_note}</span>
                    )}
                    {!isCashier && (
                      <>
                        {' '}
                        <button className="btn small action-edit-btn" onClick={() => onNavigate('medicines')}>
                          {'✏️'}
                        </button>
                      </>
                    )}
                  </li>
                ))}
                {myBranch.purchases.map((p) => (
                  <li key={`p-${p.id}`}>
                    📦 {p.invoice_no || '—'}
                    {p.rejection_note && (
                      <span className="note-text"> — {t(lang, 'reviewNote')}: {p.rejection_note}</span>
                    )}
                    {!isCashier && (
                      <>
                        {' '}
                        <button className="btn small action-edit-btn" onClick={() => onNavigate('purchases')}>
                          {'✏️'}
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {myBranch.days.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t(lang, 'date')}</th>
                    <th>{t(lang, 'itemsSold')}</th>
                    <th>{t(lang, 'itemsBought')}</th>
                    {!isCashier && <th>{t(lang, 'revenue')}</th>}
                    {!isCashier && <th>{t(lang, 'profit')}</th>}
                    <th>{t(lang, 'reviewNote')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {myBranch.days.map((d) => (
                    <tr key={d.date}>
                      <td>{d.date}</td>
                      <td>{fmt(d.summary.items_sold)}</td>
                      <td>{fmt(d.summary.items_bought)}</td>
                      {!isCashier && <td>{fmt(d.summary.revenue)}</td>}
                      {!isCashier && (
                        <td style={d.summary.profit < 0 ? { color: '#dc2626' } : undefined}>{fmt(d.summary.profit)}</td>
                      )}
                      <td>
                        {d.review_status === 'accepted' ? (
                          <span className="badge ok">{t(lang, 'dayAccepted')}</span>
                        ) : d.review_status === 'rejected' ? (
                          <span className="badge expired">{t(lang, 'rejectedLabel')}</span>
                        ) : (
                          <span className="badge warning">{t(lang, 'dayPending')}</span>
                        )}
                        {d.review_note && <div className="note-text">{d.review_note}</div>}
                      </td>
                      <td>
                        {d.review_status === 'rejected' && !isCashier && (
                          <button className="btn small" onClick={() => resubmitDay(d.branch_id, d.date)}>
                            {t(lang, 'resubmit')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {summary && (
        <div className="cards dash-cards">
          <div className="card dash-card accent-green">
            <div className="card-top">
              <span className="card-icon">💰</span>
              <span className="card-label">{t(lang, 'todayRevenue')}</span>
            </div>
            <div className="card-value">{fmt(summary.revenue)}</div>
            <div className="card-sub">{t(lang, 'currency')}</div>
          </div>
          <div className="card dash-card accent-teal">
            <div className="card-top">
              <span className="card-icon">📈</span>
              <span className="card-label">{t(lang, 'todayProfit')}</span>
            </div>
            <div className="card-value profit-value">{fmt(summary.profit)}</div>
            <div className="card-sub">
              {t(lang, 'profitMargin')}: {margin}%
            </div>
          </div>
          <div className="card dash-card accent-blue">
            <div className="card-top">
              <span className="card-icon">🧾</span>
              <span className="card-label">{t(lang, 'todayBills')}</span>
            </div>
            <div className="card-value">{fmt(summary.sales_count)}</div>
            <div className="card-sub">
              {t(lang, 'itemsSold')}: {fmt(summary.items_sold)}
            </div>
          </div>
          {!isCashier && (
            <div className="card dash-card accent-purple">
              <div className="card-top">
                <span className="card-icon">💊</span>
                <span className="card-label">{t(lang, 'totalMedicines')}</span>
              </div>
              <div className="card-value">{fmt(stock.length)}</div>
              <div className={lowCount > 0 ? 'card-sub alert' : 'card-sub'}>
                {t(lang, 'lowStock')}: {fmt(lowCount)}
              </div>
            </div>
          )}
          {balances && (
            <div className="card dash-card accent-purple">
              <div className="card-top">
                <span className="card-icon">👥</span>
                <span className="card-label">{t(lang, 'customersBalance')}</span>
              </div>
              <div className="card-value">{fmt(balances.customers)}</div>
              <div className="card-sub">{t(lang, 'currency')}</div>
            </div>
          )}
          {balances && (
            <div className="card dash-card accent-blue">
              <div className="card-top">
                <span className="card-icon">🏢</span>
                <span className="card-label">{t(lang, 'companiesBalance')}</span>
              </div>
              <div className="card-value">{fmt(balances.companies)}</div>
              <div className="card-sub">{t(lang, 'currency')}</div>
            </div>
          )}
          {stockTotals && (
            <div className="card dash-card accent-amber">
              <div className="card-top">
                <span className="card-icon">🏷️</span>
                <span className="card-label">{t(lang, 'saleValue')}</span>
              </div>
              <div className="card-value">{fmt(stockTotals.sale_value)}</div>
              <div className="card-sub">
                {t(lang, 'purchaseCost')}: {fmt(stockTotals.cost_total)}
              </div>
            </div>
          )}
        </div>
      )}

      {!isCashier && weekDays.length > 0 && (
        <div className="panel">
          <h3>📊 {t(lang, 'thisWeek')}</h3>
          <BarChart points={weekDays} revLabel={t(lang, 'revenue')} profitLabel={t(lang, 'profit')} />
        </div>
      )}
      {!isCashier && monthPoints.length > 0 && (
        <div className="monthly-charts">
          <div className="panel chart-panel">
            <div className="chart-panel-head"><h3>{t(lang, 'monthlySales')}</h3><span className="chart-chip">{t(lang, 'revenue')}</span></div>
            <LineChart points={monthPoints.map((m) => ({ label: m.label, value: m.revenue }))} color="#7c3aed" />
          </div>
          <div className="panel chart-panel">
            <div className="chart-panel-head"><h3>{t(lang, 'monthlyProfit')}</h3><span className="chart-chip">{t(lang, 'profit')}</span></div>
            <ColumnChart points={monthPoints.map((m) => ({ label: m.label, value: m.profit }))} color="#f59e0b" />
          </div>
        </div>
      )}

    </>
  );
}

// All expiry dates, always visible — unlike the dashboard warnings, which
// only show a batch once its own warning window is reached. Every batch
// with stock is listed, soonest-expiring first, with search and a filter.
interface ExpiryBatch {
  batch_id: string;
  medicine_id: string;
  created_at?: string;
  batch_no: string;
  expiry_date: string;
  quantity_on_hand: number;
  purchase_price: number | string;
  medicine_name: string;
  company: string | null;
  barcode: string | null;
  warn_months: number;
  days_remaining: number;
  level: 'expired' | 'critical' | 'warning' | 'ok';
}

type ExpiryFilter = 'all' | 'expired' | 'warning' | 'ok';

interface WriteOffRow {
  created_at: string;
  quantity_change: number;
  reason: string | null;
  medicine_name: string;
  batch_no: string;
  expiry_date: string;
  written_by: string | null;
}

function ExpiryPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<ExpiryBatch[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ExpiryFilter>('all');
  const [error, setError] = useState('');
  const [writeOffs, setWriteOffs] = useState<WriteOffRow[]>([]);
  const [woBatch, setWoBatch] = useState<ExpiryBatch | null>(null);
  const [woQty, setWoQty] = useState('');
  const [woReason, setWoReason] = useState('');
  const [woBusy, setWoBusy] = useState(false);
  const [woMsg, setWoMsg] = useState('');
  const [woDone, setWoDone] = useState('');
  const [printing, setPrinting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [branch, setBranch] = useState<BranchInfo | null>(null);

  const loadRows = () => {
    api
      .get('/stock/all-batches')
      .then((data) => setRows(data.batches as ExpiryBatch[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  };
  const loadWriteOffs = () => {
    api
      .get('/stock/write-offs')
      .then((data) => setWriteOffs(data.writeOffs as WriteOffRow[]))
      .catch((err) => {
        setWriteOffs([]);
        setError(err instanceof Error ? err.message : 'Error');
      });
  };

  useEffect(() => {
    loadRows();
    loadWriteOffs();
  }, []);

  useEffect(() => {
    api
      .get('/settings/branch')
      .then((data) => setBranch(data.branch as BranchInfo))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  // Print the expiry sheet as soon as it has rendered (same pattern as
  // the report print): the browser dialog offers both the printer and
  // "Save as PDF".
  useEffect(() => {
    if (!printing) return;
    const timer = setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 80);
    return () => clearTimeout(timer);
  }, [printing]);

  const doExport = async () => {
    setError('');
    setExporting(true);
    try {
      await api.download(
        `/stock/expiry-export?filter=${filter}&q=${encodeURIComponent(query.trim())}`,
        `pharmacy-expiry-list-${todayStr()}.xlsx`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setExporting(false);
  };

  const submitWriteOff = async () => {
    if (!woBatch) return;
    const qty = Number(woQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setWoMsg(t(lang, 'writeOffQtyInvalid'));
      return;
    }
    if (qty > woBatch.quantity_on_hand) {
      setWoMsg(t(lang, 'writeOffTooMuch'));
      return;
    }
    setWoBusy(true);
    setWoMsg('');
    try {
      await api.post(`/stock/batches/${woBatch.batch_id}/write-off`, {
        quantity: qty,
        reason: woReason.trim() || undefined,
      });
      setWoDone(t(lang, 'writeOffDone'));
      setWoBatch(null);
      setWoQty('');
      setWoReason('');
      loadRows();
      loadWriteOffs();
    } catch (err) {
      setWoMsg(err instanceof Error ? err.message : 'Error');
    } finally {
      setWoBusy(false);
    }
  };

  const q = query.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (filter === 'expired' && r.level !== 'expired') return false;
    if (filter === 'warning' && r.level !== 'warning' && r.level !== 'critical') return false;
    if (filter === 'ok' && r.level !== 'ok') return false;
    return (
      !q ||
      r.medicine_name.toLowerCase().includes(q) ||
      (r.company || '').toLowerCase().includes(q) ||
      r.batch_no.toLowerCase().includes(q)
    );
  });

  const expiredCount = rows.filter((r) => r.level === 'expired').length;
  const warnCount = rows.filter((r) => r.level === 'warning' || r.level === 'critical').length;
  const expiredRows = rows.filter((r) => r.level === 'expired');
  const warnRows = rows.filter((r) => r.level === 'warning' || r.level === 'critical');
  const okRows = rows.filter((r) => r.level === 'ok');
  const sumQty = (list: ExpiryBatch[]) => list.reduce((s, r) => s + Number(r.quantity_on_hand), 0);
  const batchValue = (r: ExpiryBatch) => Number(r.quantity_on_hand) * Number(r.purchase_price || 0);
  const expiredValue = expiredRows.reduce((s, r) => s + batchValue(r), 0);
  const levelLabel = (level: ExpiryBatch['level']) =>
    level === 'expired'
      ? t(lang, 'levelExpired')
      : level === 'critical'
        ? t(lang, 'levelCritical')
        : level === 'warning'
          ? t(lang, 'levelWarning')
          : t(lang, 'levelOk');

  const filters: { key: ExpiryFilter; label: string }[] = [
    { key: 'all', label: `${t(lang, 'filterAll')} (${rows.length})` },
    { key: 'expired', label: `${t(lang, 'filterExpired')} (${expiredCount})` },
    { key: 'warning', label: `${t(lang, 'filterWarning')} (${warnCount})` },
    { key: 'ok', label: `${t(lang, 'filterOk')} (${rows.length - expiredCount - warnCount})` },
  ];

  return (
    <>
      <div className="dash-head">
        <h2>
          {t(lang, 'expiryDates')} <span className="count-badge neutral">{rows.length}</span>
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn primary"
            onClick={doExport}
            disabled={exporting || filtered.length === 0}
          >
            📊 {exporting ? t(lang, 'loading') : t(lang, 'exportExcel')}
          </button>
          <button className="btn" onClick={() => setPrinting(true)} disabled={filtered.length === 0}>
            🖨️ {t(lang, 'printPdf')}
          </button>
        </div>
      </div>
      <p className="muted" style={{ fontSize: 14, marginTop: 4 }}>
        {t(lang, 'expiryDatesDesc')}
      </p>
      <div className="cards dash-cards">
        <div className="card dash-card accent-red">
          <div className="card-top">
            <span className="card-icon">⛔</span>
            <span className="card-label">{t(lang, 'filterExpired')}</span>
          </div>
          <div className="card-value">{fmt(expiredCount)}</div>
          <div className="card-sub">
            {fmt(sumQty(expiredRows))} {t(lang, 'units')} · {fmt(expiredValue)} {t(lang, 'currency')}
          </div>
        </div>
        <div className="card dash-card accent-amber">
          <div className="card-top">
            <span className="card-icon">⚠️</span>
            <span className="card-label">{t(lang, 'filterWarning')}</span>
          </div>
          <div className="card-value">{fmt(warnCount)}</div>
          <div className="card-sub">
            {fmt(sumQty(warnRows))} {t(lang, 'units')}
          </div>
        </div>
        <div className="card dash-card accent-green">
          <div className="card-top">
            <span className="card-icon">✅</span>
            <span className="card-label">{t(lang, 'filterOk')}</span>
          </div>
          <div className="card-value">{fmt(okRows.length)}</div>
          <div className="card-sub">
            {fmt(sumQty(okRows))} {t(lang, 'units')}
          </div>
        </div>
        <div className="card dash-card accent-blue">
          <div className="card-top">
            <span className="card-icon">💸</span>
            <span className="card-label">{t(lang, 'expiredValue')}</span>
          </div>
          <div className="card-value">{fmt(expiredValue)}</div>
          <div className="card-sub">{t(lang, 'currency')}</div>
        </div>
      </div>
      {error && <div className="error-box">{error}</div>}
      <div className="tabs">
        {filters.map((f) => (
          <button
            key={f.key}
            className={filter === f.key ? 'active' : ''}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>
      <input
        className="search-input"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t(lang, 'searchExpiry')}
      />
      {woBatch && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>🗑️ {t(lang, 'writeOffTitle')}</h3>
          <p className="muted" style={{ fontSize: 14 }}>
            {woBatch.medicine_name} — {t(lang, 'batch')}: {woBatch.batch_no} ·{' '}
            {t(lang, 'expiryDate')}: {String(woBatch.expiry_date).slice(0, 10)} ·{' '}
            {t(lang, 'qty')}: {woBatch.quantity_on_hand}
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label>
              {t(lang, 'writeOffQty')}{' '}
              <input
                type="number"
                min={1}
                max={woBatch.quantity_on_hand}
                value={woQty}
                onChange={(e) => setWoQty(e.target.value)}
                style={{ width: 90 }}
              />
            </label>
            <label>
              {t(lang, 'writeOffReason')}{' '}
              <input
                type="text"
                value={woReason}
                onChange={(e) => setWoReason(e.target.value)}
                placeholder={t(lang, 'writeOffReasonPh')}
                style={{ width: 220 }}
              />
            </label>
            <button className="btn-danger" onClick={submitWriteOff} disabled={woBusy}>
              {t(lang, 'writeOffConfirm')}
            </button>
            <button className="btn-secondary" onClick={() => { setWoBatch(null); setWoMsg(''); }} disabled={woBusy}>
              {t(lang, 'writeOffCancel')}
            </button>
          </div>
          {Number(woQty) > 0 && (
            <p className="muted" style={{ fontSize: 14, marginTop: 8 }}>
              {t(lang, 'total')}: {fmt(Number(woQty) * Number(woBatch.purchase_price || 0))}{' '}
              {t(lang, 'currency')}
            </p>
          )}
          {woMsg && <div className="error-box" style={{ marginTop: 8 }}>{woMsg}</div>}
        </div>
      )}
      {woDone && <div className="success-box">{woDone}</div>}
      <div className="panel">
        {filtered.length === 0 ? (
          <p className="empty-note">{rows.length === 0 ? t(lang, 'noBatches') : t(lang, 'noResults')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'medicine')}</th>
                  <th>{t(lang, 'company')}</th>
                  <th>{t(lang, 'batch')}</th>
                  <th>{t(lang, 'expiryDate')}</th>
                  <th>{t(lang, 'daysLeft')}</th>
                  <th>{t(lang, 'qty')}</th>
                  <th>{t(lang, 'batchValue')}</th>
                  <th>{t(lang, 'warnMonthsCol')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr
                    key={b.batch_id}
                    className={
                      b.level === 'expired'
                        ? 'row-expired'
                        : b.level === 'warning' || b.level === 'critical'
                          ? 'row-warning'
                          : ''
                    }
                  >
                    <td>{b.medicine_name}</td>
                    <td>{b.company || '—'}</td>
                    <td>{b.batch_no}</td>
                    <td>{String(b.expiry_date).slice(0, 10)}</td>
                    <td
                      className={
                        b.days_remaining < 0
                          ? 'days-neg'
                          : b.level === 'warning' || b.level === 'critical'
                            ? 'qty-low'
                            : ''
                      }
                    >
                      {b.days_remaining}
                    </td>
                    <td>{b.quantity_on_hand}</td>
                    <td>{fmt(batchValue(b))}</td>
                    <td>{b.warn_months ?? 3}</td>
                    <td>
                      <span className={`badge ${b.level}`}>{levelLabel(b.level)}</span>{' '}
                      {b.level === 'expired' && (
                        <button
                          className="btn small"
                          onClick={() => {
                            setWoBatch(b);
                            setWoQty(String(b.quantity_on_hand));
                            setWoReason('');
                            setWoMsg('');
                            setWoDone('');
                          }}
                        >
                          {t(lang, 'writeOff')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <h3 style={{ marginTop: 24 }}>🗑️ {t(lang, 'writeOffHistory')}</h3>
      <div className="panel">
        {writeOffs.length === 0 ? (
          <p className="empty-note">{t(lang, 'writeOffEmpty')}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'writeOffDate')}</th>
                  <th>{t(lang, 'medicine')}</th>
                  <th>{t(lang, 'batch')}</th>
                  <th>{t(lang, 'expiryDate')}</th>
                  <th>{t(lang, 'qty')}</th>
                  <th>{t(lang, 'writeOffReason')}</th>
                  <th>{t(lang, 'writtenBy')}</th>
                </tr>
              </thead>
              <tbody>
                {writeOffs.map((w, i) => (
                  <tr key={i}>
                    <td>{String(w.created_at).slice(0, 10)}</td>
                    <td>{w.medicine_name}</td>
                    <td>{w.batch_no}</td>
                    <td>{String(w.expiry_date).slice(0, 10)}</td>
                    <td>{Math.abs(Number(w.quantity_change))}</td>
                    <td>{w.reason || '—'}</td>
                    <td>{w.written_by || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {printing &&
        createPortal(
          <div id="report-print" dir={lang === 'en' ? 'ltr' : 'rtl'}>
            <div className="print-head">
              <div className="print-org">{t(lang, 'appName')}</div>
              <div className="print-meta">
                <span>
                  {t(lang, 'branchCol')}: {branch?.name || '—'}
                </span>
                {branch?.phone && (
                  <span>
                    {t(lang, 'phone')}: {branch.phone}
                  </span>
                )}
                <span>
                  {t(lang, 'dateLabel')}: {todayStr()}
                </span>
              </div>
              <div className="print-title">
                {t(lang, 'expiryDates')} —{' '}
                {filter === 'all'
                  ? t(lang, 'filterAll')
                  : filter === 'expired'
                    ? t(lang, 'filterExpired')
                    : filter === 'warning'
                      ? t(lang, 'filterWarning')
                      : t(lang, 'filterOk')}
              </div>
            </div>
            <table className="print-nums">
              <thead>
                <tr>
                  <th>{t(lang, 'medicine')}</th>
                  <th>{t(lang, 'batch')}</th>
                  <th>{t(lang, 'expiryDate')}</th>
                  <th>{t(lang, 'daysLeft')}</th>
                  <th>{t(lang, 'qty')}</th>
                  <th>{t(lang, 'batchValue')}</th>
                  <th>{t(lang, 'expiryStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.batch_id}>
                    <td>{b.medicine_name}</td>
                    <td>{b.batch_no}</td>
                    <td>{String(b.expiry_date).slice(0, 10)}</td>
                    <td>{b.days_remaining}</td>
                    <td>{b.quantity_on_hand}</td>
                    <td>{fmt(batchValue(b))}</td>
                    <td>{levelLabel(b.level)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t(lang, 'total')}</td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td>{fmt(sumQty(filtered))}</td>
                  <td>{fmt(filtered.reduce((s, r) => s + batchValue(r), 0))}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
            <div className="print-footer">
              {t(lang, 'generatedOn')}: {kabulNowStr()}
            </div>
            <div className="print-signatures">
              <div className="print-sign">{t(lang, 'signPrepared')}</div>
              <div className="print-sign">{t(lang, 'signManager')}</div>
            </div>
            <div className="print-dev">{t(lang, 'printDevLine')}</div>
          </div>,
          document.body
        )}
    </>
  );
}

function Medicines({ lang, prefillBarcode, onPrefillConsumed }: { lang: Lang; prefillBarcode: string; onPrefillConsumed: () => void }) {
  const [rows, setRows] = useState<StockRow[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const blankForm = {
    name: '',
    generic_name: '',
    company: '',
    barcode: '',
    unit: 'tablet',
    category: '',
    sale_price: '',
    min_stock: '10',
    warn_months: '3',
    init_qty: '',
    init_price: '',
    init_expiry: '',
    init_batch: '',
    init_supplier: '',
  };
  const [form, setForm] = useState(blankForm);
  // Cost of the stock on hand for the medicine being edited (weighted
  // average from GET /stock) — the sale price may never go below it.
  const [editingCost, setEditingCost] = useState(0);

  // Arriving from the till with an unknown scanned barcode: open the
  // add form with that barcode already filled in, then consume the
  // prefill so a later visit to this page starts normally.
  const prefillRef = useRef(prefillBarcode);
  useEffect(() => {
    const code = prefillRef.current;
    if (code) {
      setEditingId(null);
      setForm({ ...blankForm, barcode: code });
      setFormOpen(true);
      onPrefillConsumed();
      window.scrollTo({ top: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startEdit = (r: StockRow) => {
    setEditingId(r.medicine_id);
    setEditingCost(Number(r.cost_price) || 0);
    setFormOpen(true);
    setError('');
    setMsg('');
    setForm({
      ...blankForm,
      name: r.name,
      generic_name: r.generic_name || '',
      company: r.company || '',
      barcode: r.barcode || '',
      unit: r.unit || 'tablet',
      category: r.category || '',
      sale_price: String(r.sale_price ?? ''),
      min_stock: String(r.min_stock ?? 10),
      warn_months: String(r.warn_months ?? 3),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingCost(0);
    setFormOpen(false);
    setError('');
    setMsg('');
    setForm(blankForm);
  };

  const doDelete = async (id: string) => {
    setError('');
    setMsg('');
    try {
      await api.del(`/medicines/${id}`);
      if (editingId === id) cancelEdit();
      setConfirmDeleteId(null);
      setMsg(t(lang, 'medicineDeleted'));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const load = async () => {
    const data = await api.get('/stock');
    setRows(data.stock as StockRow[]);
  };

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    api
      .get('/suppliers')
      .then((data) => setSuppliers(data.suppliers as Supplier[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const q = query.trim().toLowerCase();
  const filtered = rows.filter(
    (r) =>
      (!q ||
        r.name.toLowerCase().includes(q) ||
        (r.generic_name || '').toLowerCase().includes(q) ||
        (r.barcode || '').toLowerCase().includes(q)) &&
      (stockFilter === 'all'
        ? true
        : stockFilter === 'low'
          ? r.low_stock
          : Number(r.total_quantity) === 0)
  );
  const barcodeExact = query.trim();
  const lowCount = rows.filter((r) => r.low_stock).length;
  const outCount = rows.filter((r) => Number(r.total_quantity) === 0).length;
  const unitOptions = [...new Set(rows.map((r) => r.unit).filter(Boolean))].sort();
  const categoryOptions = [...new Set(rows.map((r) => r.category || '').filter(Boolean))].sort();

  // Soft warning when the typed name already exists under another record —
  // the barcode check still guards true duplicates at save time.
  const checkName = () => {
    const n = form.name.trim().toLowerCase();
    if (!n) return;
    const dup = rows.find((r) => r.name.toLowerCase() === n && r.medicine_id !== editingId);
    if (dup) {
      setMsg('');
      setError(`${t(lang, 'nameExists')}: ${dup.name}`);
    }
  };

  const expiryCell = (r: StockRow) => {
    if (!r.nearest_expiry) return '—';
    const d = String(r.nearest_expiry).slice(0, 10);
    const days = Math.ceil(
      (new Date(`${d}T00:00:00`).getTime() - new Date(`${todayStr()}T00:00:00`).getTime()) / 86400000
    );
    if (days < 0) {
      return (
        <>
          <div>{d}</div>
          <span className="badge expired">{t(lang, 'levelExpired')}</span>
        </>
      );
    }
    const warnDays = Number(r.warn_months || 3) * 30;
    return (
      <>
        <div>{d}</div>
        <div className={days <= warnDays ? 'qty-low' : 'muted'} style={{ fontSize: 12.5 }}>
          {days} {t(lang, 'daysLeft')}
        </div>
      </>
    );
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  // Scanner support: as soon as a barcode is scanned (or typed) into the
  // barcode box, look it up — warn if this medicine already exists so it is
  // never added twice, or confirm it is new and the rest can be filled in.
  const checkBarcode = async (code: string) => {
    const c = code.trim();
    if (!c) return;
    try {
      const data: any = await api.get(`/medicines?barcode=${encodeURIComponent(c)}`);
      if (data.medicines && data.medicines.length > 0) {
        if (data.medicines[0].id === editingId) return; // the medicine being edited
        setMsg('');
        setError(`${t(lang, 'barcodeExists')}: ${data.medicines[0].name}`);
      } else {
        // New to this pharmacy — try the free online product databases as a
        // helper. They cover some international products and none of others,
        // so a hit only PREFILLS name/company for the pharmacist to check;
        // a miss (or no internet) leaves manual entry exactly as before.
        const product: any = await lookupOnline(c);
        if (product && (product.product_name || product.brands)) {
          setForm((f: any) => ({
            ...f,
            name: f.name || product.product_name || '',
            company: f.company || String(product.brands || '').split(',')[0].trim(),
          }));
          setError('');
          setMsg(t(lang, 'barcodeOnlineFound'));
        } else {
          setError('');
          setMsg(t(lang, 'barcodeNew'));
        }
      }
    } catch {
      /* Lookup failed — the save-time checks still apply. */
    }
  };

  const lookupOnline = async (code: string): Promise<any> => {
    const sources = [
      `https://world.openproductsfacts.org/api/v0/product/${encodeURIComponent(code)}.json`,
      `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(code)}.json`,
    ];
    for (const url of sources) {
      try {
        const res = await fetch(url);
        const data = await res.json();
        if (data && data.status === 1 && data.product) return data.product;
      } catch {
        /* Offline or blocked — try the next source. */
      }
    }
    return null;
  };

  // Floor for the sale price box: the cost of the stock on hand when
  // editing, the initial purchase price when creating with stock.
  const saleFloor = editingId
    ? editingCost
    : (Number(form.init_qty) || 0) > 0
      ? Number(form.init_price) || 0
      : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    // All main fields are required — the medicine is only saved once every
    // one of them is filled in; the error names the empty ones.
    const missing: string[] = [];
    if (!form.name.trim()) missing.push(t(lang, 'name'));
    if (!form.generic_name.trim()) missing.push(t(lang, 'genericName'));
    if (!form.company.trim()) missing.push(t(lang, 'company'));
    if (!form.barcode.trim()) missing.push(t(lang, 'barcodeLabel'));
    if (!form.unit.trim()) missing.push(t(lang, 'unit'));
    if (!form.category.trim()) missing.push(t(lang, 'category'));
    if (form.min_stock.trim() === '') missing.push(t(lang, 'minStockLabel'));
    if (missing.length > 0) {
      setError(`${t(lang, 'fillRequired')}: ${missing.join(', ')}`);
      return;
    }
    const initQty = Number(form.init_qty) || 0;
    if (initQty > 0 && !form.init_expiry) {
      setError(t(lang, 'expiryNeeded'));
      return;
    }
    // Never sell below the rate. Editing: the sale price must be at least
    // the cost of the stock on hand (0 = no stock, no floor). Creating:
    // at least the initial stock's purchase price, when one is entered.
    if (saleFloor > 0 && Number(form.sale_price) < saleFloor) {
      setError(`${t(lang, 'saleBelowCost')} — ${fmt(Number(form.sale_price))} < ${fmt(saleFloor)}`);
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name.trim(),
        generic_name: form.generic_name.trim() || undefined,
        company: form.company.trim() || undefined,
        barcode: form.barcode.trim() || undefined,
        unit: form.unit.trim() || undefined,
        category: form.category.trim() || undefined,
        sale_price: form.sale_price === '' ? undefined : Number(form.sale_price),
        min_stock: form.min_stock === '' ? undefined : Number(form.min_stock),
        warn_months: form.warn_months.trim() === '' ? undefined : Number(form.warn_months),
      };
      if (editingId) {
        // Correcting an existing medicine — details only, stock untouched.
        const res = await api.put(`/medicines/${editingId}`, payload);
        // Editing a rejected medicine sends it back for approval.
        setMsg(t(lang, res.medicine?.approval_status === 'pending' ? 'resubmittedMsg' : 'medicineUpdated'));
        setEditingId(null);
        setFormOpen(false);
      } else {
        const res = await api.post('/medicines', {
          ...payload,
          initial_stock:
            initQty > 0
              ? {
                  quantity: initQty,
                  purchase_price: form.init_price === '' ? 0 : Number(form.init_price),
                  expiry_date: form.init_expiry,
                  batch_no: form.init_batch.trim() || undefined,
                  supplier_id: form.init_supplier || undefined,
                }
              : undefined,
        });
        // In a child branch a new medicine waits for the Main Branch.
        setMsg(t(lang, res.medicine?.approval_status === 'pending' ? 'sentForApproval' : 'added'));
      }
      setForm(blankForm);
      setEditingCost(0);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="dash-head">
        <h2>
          {t(lang, 'medicines')} <span className="count-badge neutral">{rows.length}</span>
        </h2>
        {!formOpen && (
          <button
            className="btn-primary"
            style={{ width: 'auto', marginTop: 0 }}
            onClick={() => {
              cancelEdit();
              setFormOpen(true);
            }}
          >
            ➕ {t(lang, 'addMedicine')}
          </button>
        )}
      </div>

      {formOpen && (
      <div className="panel">
        <h3>{editingId ? `✏️ ${t(lang, 'editMedicine')}` : `➕ ${t(lang, 'addMedicine')}`}</h3>
        <form onSubmit={submit}>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'name')} *</label>
              <input value={form.name} onChange={set('name')} onBlur={checkName} />
            </div>
            <div className="field">
              <label>{t(lang, 'genericName')} *</label>
              <input id="med-generic" value={form.generic_name} onChange={set('generic_name')} />
            </div>
            <div className="field">
              <label>{t(lang, 'company')} *</label>
              <input value={form.company} onChange={set('company')} />
            </div>
            <div className="field">
              <label>{t(lang, 'barcodeLabel')} *</label>
              <input
                value={form.barcode}
                onChange={set('barcode')}
                onBlur={() => checkBarcode(form.barcode)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    // A scanner "types" the code, then presses Enter — check
                    // the code and move to the next box instead of submitting.
                    e.preventDefault();
                    checkBarcode(form.barcode);
                    document.getElementById('med-generic')?.focus();
                  }
                }}
              />
            </div>
            <div className="field">
              <label>{t(lang, 'unit')} *</label>
              <input value={form.unit} onChange={set('unit')} list="med-units" />
              <datalist id="med-units">
                {unitOptions.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label>{t(lang, 'category')} *</label>
              <input value={form.category} onChange={set('category')} list="med-categories" />
              <datalist id="med-categories">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label>{t(lang, 'minStockLabel')} *</label>
              <input type="number" min="0" step="1" value={form.min_stock} onChange={set('min_stock')} />
            </div>
            <div className="field">
              <label>{t(lang, 'warnMonths')}</label>
              <input type="number" min="0" max="24" step="1" value={form.warn_months} onChange={set('warn_months')} />
            </div>
          </div>
          {error && <div className="error-box">{error}</div>}
          {msg && <div className="success-box">{msg}</div>}
          <button className="btn-save" type="submit" disabled={busy}>
            {busy ? t(lang, 'loading') : editingId ? t(lang, 'saveChanges') : t(lang, 'save')}
          </button>
          {editingId && (
            <button
              className="btn-secondary"
              type="button"
              onClick={cancelEdit}
              style={{ marginInlineStart: 8 }}
            >
              {t(lang, 'cancelBtn')}
            </button>
          )}
        </form>
      </div>
      )}

      <div className="panel">
        <div className="med-toolbar">
          <input
            className="search-input"
            placeholder={t(lang, 'search')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className={`chip ${stockFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStockFilter('all')}
          >
            {t(lang, 'allFilter')} ({rows.length})
          </button>
          <button
            type="button"
            className={`chip ${stockFilter === 'low' ? 'active' : ''}`}
            onClick={() => setStockFilter('low')}
          >
            {t(lang, 'lowStock')} ({lowCount})
          </button>
          <button
            type="button"
            className={`chip ${stockFilter === 'out' ? 'active' : ''}`}
            onClick={() => setStockFilter('out')}
          >
            {t(lang, 'outOfStock')} ({outCount})
          </button>
        </div>
        {filtered.length === 0 ? (
          <p className="muted" style={{ fontSize: 15 }}>
            {t(lang, 'noMedicines')}
          </p>
        ) : (
          <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'name')}</th>
                <th>{t(lang, 'company')}</th>
                <th>{t(lang, 'barcodeLabel')}</th>
                <th>{t(lang, 'unit')}</th>
                <th>{t(lang, 'category')}</th>
                <th>{t(lang, 'salePrice')}</th>
                <th>{t(lang, 'minStockLabel')}</th>
                <th>{t(lang, 'stockQty')}</th>
                <th>{t(lang, 'nearestExpiry')}</th>
                <th>{t(lang, 'dateAdded')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr
                  key={r.medicine_id}
                  className={barcodeExact && r.barcode === barcodeExact ? 'highlight' : ''}
                >
                  <td style={{ whiteSpace: 'normal' }}>
                    <div>{r.name}</div>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {r.generic_name || '—'}
                    </div>
                    {r.low_stock && <span className="badge low">{t(lang, 'lowBadge')}</span>}
                    {r.approval_status === 'pending' && (
                      <span className="badge warning">{t(lang, 'pendingApproval')}</span>
                    )}
                    {r.approval_status === 'rejected' && (
                      <>
                        <span className="badge expired">{t(lang, 'rejectedLabel')}</span>
                        {r.rejection_note && <div className="note-text">{r.rejection_note}</div>}
                      </>
                    )}
                  </td>
                  <td>{r.company || '—'}</td>
                  <td>{r.barcode || '—'}</td>
                  <td>{r.unit}</td>
                  <td>{r.category || '—'}</td>
                  <td>{fmt(Number(r.sale_price))}</td>
                  <td>{fmt(Number(r.min_stock))}</td>
                  <td
                    className={
                      Number(r.total_quantity) === 0 ? 'qty-zero' : r.low_stock ? 'qty-low' : ''
                    }
                  >
                    {fmt(r.total_quantity)}
                  </td>
                  <td>{expiryCell(r)}</td>
                  <td>{String(r.created_at).slice(0, 10)}</td>
                  <td>
                    <button type="button" className="btn-secondary action-edit-btn" onClick={() => startEdit(r)}>
                      ✏️ {'✏️'}
                    </button>{' '}
                    {confirmDeleteId === r.medicine_id ? (
                      <button
                        type="button"
                        className="btn-secondary action-delete-btn armed"
                        onClick={() => doDelete(r.medicine_id)}
                      >
                        {t(lang, 'sureDelete')}
                        {r.total_quantity > 0 ? ` (${fmt(r.total_quantity)})` : ''}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary action-delete-btn"
                        onClick={() => setConfirmDeleteId(r.medicine_id)}
                      >
                        🗑️ {'🗑️'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </>
  );
}

function SalesPage({ lang, role, onAddMedicine }: { lang: Lang; role: string; onAddMedicine: (barcode: string) => void }) {
  // A cashier sells and views their own bills; returns, voids and credit
  // payments need a pharmacist or admin (the server enforces this too).
  const canManage = role !== 'cashier';
  const [stock, setStock] = useState<StockRow[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [recent, setRecent] = useState<SaleRow[]>([]);
  const [query, setQuery] = useState('');
  const [bill, setBill] = useState<BillItem[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [discount, setDiscount] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<SaleDetail | null>(null);
  const [retQtys, setRetQtys] = useState<Record<string, string>>({});
  const [retError, setRetError] = useState('');
  const [retMsg, setRetMsg] = useState('');
  const [retBusy, setRetBusy] = useState(false);
  const [paid, setPaid] = useState('');
  const [lastSaleId, setLastSaleId] = useState('');
  const [billQuery, setBillQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [branch, setBranch] = useState<BranchInfo | null>(null);
  const [today, setToday] = useState<Summary | null>(null);
  const [receipt, setReceipt] = useState<SaleDetail | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMsg, setPayMsg] = useState('');
  const [payError, setPayError] = useState('');
  const [voidArm, setVoidArm] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  // Scanner-first till: the medicine search box is where scans land, so
  // after any click that is not inside a field (picking a result, the
  // quantity buttons, completing a sale, ...) the cursor returns to the
  // search box by itself — scanning never needs a click first.
  const focusSearch = () => setTimeout(() => searchRef.current?.focus(), 0);
  const refocusOnClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    focusSearch();
  };

  const loadStock = async () => {
    const data = await api.get('/stock');
    setStock(data.stock as StockRow[]);
  };
  const loadToday = async () => {
    try {
      const data = await api.get('/reports/daily');
      setToday(data.summary as Summary);
    } catch {
      setToday(null);
    }
  };
  const loadRecent = async () => {
    const params = new URLSearchParams();
    if (billQuery.trim()) params.set('q', billQuery.trim());
    if (dateFrom) params.set('from', dateFrom);
    if (dateTo) params.set('to', dateTo);
    const qs = params.toString();
    const data = await api.get(`/sales${qs ? `?${qs}` : ''}`);
    setRecent(data.sales as SaleRow[]);
  };

  useEffect(() => {
    loadStock().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    loadToday();
    api
      .get('/customers')
      .then((data) => setCustomers(data.customers as Customer[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    api
      .get('/settings/branch')
      .then((data) => setBranch(data.branch as BranchInfo))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  useEffect(() => {
    loadRecent().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billQuery, dateFrom, dateTo]);

  // Print the receipt as soon as it has rendered.
  useEffect(() => {
    if (!receipt) return;
    const timer = setTimeout(() => {
      window.print();
      setReceipt(null);
    }, 80);
    return () => clearTimeout(timer);
  }, [receipt]);

  const printSale = async (saleId: string) => {
    try {
      const data = await api.get(`/sales/${saleId}`);
      setReceipt(data.sale as SaleDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const q = query.trim().toLowerCase();
  const results = q
    ? stock.filter(
        (r) =>
          // Waiting or rejected medicines are not sellable yet. The
          // checks are written so an old server without the field
          // still shows the medicine.
          r.approval_status !== 'pending' &&
          r.approval_status !== 'rejected' &&
          (r.name.toLowerCase().includes(q) ||
            (r.generic_name || '').toLowerCase().includes(q) ||
            (r.barcode || '').toLowerCase().includes(q))
      ).sort((a, b) => {
        const base = (n: string) => n.replace(/\d+\s*(mg|ml|g|mcg).*/i, '').trim().toLowerCase();
        const num = (n: string) => Number((n.match(/(\d+)\s*(mg|ml|g|mcg)/i) || [])[1] || 0);
        return base(a.name).localeCompare(base(b.name)) || num(a.name) - num(b.name);
      })
    : [];
  // A scanned code the system does not know: 8+ digits with no match.
  // (Cashiers cannot add medicines, so they only see "no results".)
  const scannedCode = query.trim();
  const unknownBarcode = canManage && q !== '' && results.length === 0 && /^\d{8,}$/.test(scannedCode);

  const addToBill = (med: StockRow) => {
    // Same filter as the search results: pending/rejected medicines are
    // not sellable yet, and an out-of-stock row is not addable.
    if (med.approval_status === 'pending' || med.approval_status === 'rejected') {
      setError(t(lang, 'needsApproval'));
      return;
    }
    if (Number(med.total_quantity) <= 0) {
      setError(t(lang, 'outOfStock'));
      return;
    }
    setMsg('');
    setBill((b) => {
      const existing = b.find((i) => i.medicine_id === med.medicine_id);
      if (existing) {
        return b.map((i) =>
          i.medicine_id === med.medicine_id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...b,
        {
          medicine_id: med.medicine_id,
          name: med.name,
          unit_price: String(Number(med.sale_price)),
          original_price: Number(med.sale_price),
          cost_price: Number(med.cost_price || 0),
          discount_percent: '',
          quantity: 1,
        },
      ];
    });
  };

  // A barcode scanner "types" the barcode and presses Enter — an exact
  // barcode match on Enter adds that medicine straight to the bill.
  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = query.trim();
    if (!code) return;
    const exact = stock.find((r) => r.barcode === code);
    if (exact) {
      // A scanned code must pass the same checks as a clicked row:
      // pending/rejected and out-of-stock medicines are not addable.
      if (exact.approval_status === 'pending' || exact.approval_status === 'rejected') {
        setError(t(lang, 'needsApproval'));
        return;
      }
      if (Number(exact.total_quantity) <= 0) {
        setError(t(lang, 'outOfStock'));
        return;
      }
      addToBill(exact);
      setQuery('');
    } else if (results.length === 1) {
      addToBill(results[0]);
      setQuery('');
    } else if (canManage && /^\d{8,}$/.test(code)) {
      // A scanned barcode the system does not know: open the add form
      // with the barcode already filled in.
      onAddMedicine(code);
    }
  };

  const setQty = (medicineId: string, qty: number) => {
    setBill((b) =>
      b.map((i) =>
        i.medicine_id === medicineId
          ? { ...i, quantity: Number.isFinite(qty) && qty > 0 ? Math.floor(qty) : 1 }
          : i
      )
    );
  };

  const setPrice = (medicineId: string, price: string) =>
    setBill((b) =>
      b.map((i) => (i.medicine_id === medicineId ? { ...i, unit_price: price } : i))
    );

  const setDisPercent = (medicineId: string, value: string) =>
    setBill((b) =>
      b.map((i) => (i.medicine_id === medicineId ? { ...i, discount_percent: value } : i))
    );
  const effectivePrice = (i: BillItem) =>
    Math.round((Number(i.unit_price) || 0) * (1 - (Number(i.discount_percent) || 0) / 100) * 100) / 100;

  const removeItem = (medicineId: string) =>
    setBill((b) => b.filter((i) => i.medicine_id !== medicineId));

  const subtotal = bill.reduce((sum, i) => sum + effectivePrice(i) * i.quantity, 0);
  const totalItems = bill.reduce((sum, i) => sum + i.quantity, 0);
  const discountNum = discount === '' ? 0 : Number(discount) || 0;
  const net = Math.max(0, subtotal - discountNum);
  const paidNum = paid === '' ? net : Number(paid) || 0;
  const duePreview = Math.max(0, net - paidNum);

  const complete = async () => {
    setError('');
    setMsg('');
    if (bill.length === 0) {
      setError(t(lang, 'billEmpty'));
      return;
    }
    const badPrice = bill.find(
      (i) => i.unit_price === '' || !Number.isFinite(Number(i.unit_price)) || Number(i.unit_price) < 0
    );
    if (badPrice) {
      setError(`${t(lang, 'salePrice')}: ${badPrice.name}`);
      return;
    }
    const badDis = bill.find(
      (i) =>
        i.discount_percent !== '' &&
        (!Number.isFinite(Number(i.discount_percent)) ||
          Number(i.discount_percent) < 0 ||
          Number(i.discount_percent) > 100)
    );
    if (badDis) {
      setError(`${t(lang, 'disPercent')}: ${badDis.name}`);
      return;
    }
    if (discountNum < 0) {
      setError(`${t(lang, 'discount')} < 0`);
      return;
    }
    if (discountNum > subtotal) {
      setError(`${t(lang, 'discount')} > ${fmt(subtotal)} ${t(lang, 'currency')}`);
      return;
    }
    if (paidNum < 0) {
      setError(`${t(lang, 'paidAmount')} < 0`);
      return;
    }
    if (paidNum > net) {
      setError(`${t(lang, 'paidAmount')} > ${t(lang, 'netTotal')}`);
      return;
    }
    if (duePreview > 0 && !customerId) {
      setError(t(lang, 'creditNeedsCustomer'));
      return;
    }
    setBusy(true);
    try {
      const data = await api.post('/sales', {
        items: bill.map((i) => ({
          medicine_id: i.medicine_id,
          quantity: i.quantity,
          unit_price: Number(i.unit_price),
          discount_percent: Number(i.discount_percent) || 0,
        })),
        discount: discountNum,
        customer_id: customerId || undefined,
        paid_amount: paid === '' ? undefined : paidNum,
      });
      setMsg(
        `✅ ${t(lang, 'saleDone')}: ${data.sale.invoice_no} — ${fmt(Number(data.sale.net_total))} ${t(lang, 'currency')}`
      );
      setLastSaleId(data.sale.id as string);
      setBill([]);
      setDiscount('');
      setPaid('');
      setCustomerId('');
      await Promise.all([loadStock(), loadRecent(), loadToday()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  // Till shortcuts: F2 focuses the search box, Ctrl+Enter completes the
  // sale, Escape closes an open bill detail or clears the search box.
  // The ref always holds the newest complete/detail so the one listener
  // registered below never works with stale values.
  const latest = useRef<{ complete: () => void; detail: SaleDetail | null }>({
    complete: () => {},
    detail: null,
  });
  latest.current = { complete, detail };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        focusSearch();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        void latest.current.complete();
      } else if (e.key === 'Escape') {
        if (latest.current.detail) {
          setDetail(null);
        } else if (document.activeElement === searchRef.current) {
          setQuery('');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openReturn = async (saleId: string) => {
    setError('');
    setRetError('');
    setRetMsg('');
    setRetQtys({});
    setPayAmount('');
    setPayMsg('');
    setPayError('');
    setVoidArm(false);
    try {
      const data = await api.get(`/sales/${saleId}`);
      setDetail(data.sale as SaleDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  // A discounted bill refunds the discount-net amount: the server's
  // saleMoney() scales refunds by net_total/total_amount.
  const refundFactor = detail
    ? Number(detail.total_amount) === 0
      ? 0
      : Number(detail.net_total) / Number(detail.total_amount)
    : 0;

  const detailDue = detail ? Number(detail.due_amount || 0) : 0;
  const detailAllReturned = detail
    ? detail.items.every((it) => it.returned_quantity >= it.quantity)
    : false;

  const submitPayment = async () => {
    if (!detail) return;
    setPayError('');
    setPayMsg('');
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError(t(lang, 'paidAmount'));
      return;
    }
    setRetBusy(true);
    try {
      await api.post(`/sales/${detail.id}/payment`, { amount });
      setPayMsg(t(lang, 'paymentDone'));
      setPayAmount('');
      const fresh = await api.get(`/sales/${detail.id}`);
      setDetail(fresh.sale as SaleDetail);
      await loadRecent();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Error');
    }
    setRetBusy(false);
  };

  const submitVoid = async () => {
    if (!detail) return;
    if (!voidArm) {
      setVoidArm(true);
      return;
    }
    setRetError('');
    setRetMsg('');
    setRetBusy(true);
    try {
      const prevRefunded = Number(detail.refunded_total || 0);
      await api.post(`/sales/${detail.id}/void`, {});
      setVoidArm(false);
      const fresh = await api.get(`/sales/${detail.id}`);
      setDetail(fresh.sale as SaleDetail);
      const refunded = Math.max(
        0,
        Number((fresh.sale as SaleDetail).refunded_total || 0) - prevRefunded
      );
      setRetMsg(
        `${t(lang, 'voidedFull')} — ${t(lang, 'refundTotal')}: ${fmt(refunded)} ${t(lang, 'currency')}`
      );
      await Promise.all([loadStock(), loadRecent(), loadToday()]);
    } catch (err) {
      setRetError(err instanceof Error ? err.message : 'Error');
    }
    setRetBusy(false);
  };

  return (
    <>
      <div className="dash-head pos-head">
        <h2>{t(lang, 'sales')}</h2>
        {today && (
          <span className="today-strip">
            {t(lang, 'todayRevenue')}: {fmt(Number(today.sales_count))} · {fmt(Number(today.revenue))}{' '}
            {t(lang, 'currency')}
          </span>
        )}
      </div>
      <div className="pos-grid" onClick={refocusOnClick}>
        <div className="panel" style={{ marginTop: 0 }}>
          <form onSubmit={onSearchSubmit}>
            <input
              ref={searchRef}
              className="search-input"
              placeholder={t(lang, 'searchMedicine')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
          </form>
          <p className="shortcut-hint">{t(lang, 'posShortcuts')}</p>
          {!q && (
            <div className="pos-hint">
              <div className="pos-hint-icon">🔍</div>
              <p>{t(lang, 'posHint')}</p>
            </div>
          )}
          {q && results.length === 0 && !unknownBarcode && (
            <p className="muted" style={{ fontSize: 15 }}>
              {t(lang, 'noResults')}
            </p>
          )}
          {unknownBarcode && (
            <div className="unknown-barcode">
              <p>
                {t(lang, 'unknownBarcode')}: <strong dir="ltr">{scannedCode}</strong>
              </p>
              <button className="btn-primary" onClick={() => onAddMedicine(scannedCode)}>
                ➕ {t(lang, 'addMedicineWithBarcode')}
              </button>
            </div>
          )}
          {results.length > 0 && (
            <div className="table-scroll excel-scroll">
              <table className="excel-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t(lang, 'name')}</th>
                    <th>{t(lang, 'available')}</th>
                    {canManage && <th>{t(lang, 'purchasePrice')}</th>}
                    <th>{t(lang, 'salePrice')}</th>
                    <th>{t(lang, 'expiryDate')}</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((r, idx) => (
                    <tr key={r.medicine_id} onClick={() => addToBill(r)} className="excel-row">
                      <td>{results.length - idx}</td>
                      <td>
                        {r.name}
                        {r.generic_name && <div className="r-generic">{r.generic_name}</div>}
                      </td>
                      <td
                        className={
                          Number(r.total_quantity) === 0 ? 'qty-zero' : r.low_stock ? 'qty-low' : ''
                        }
                      >
                        {fmt(r.total_quantity)}
                      </td>
                      {canManage && (
                        <td className="r-cost">
                          {Number(r.cost_price) > 0 ? fmt(Number(r.cost_price)) : '—'}
                        </td>
                      )}
                      <td className="r-price">{fmt(Number(r.sale_price))}</td>
                      <td>{r.nearest_expiry ? String(r.nearest_expiry).slice(0, 10) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="panel pos-bill" style={{ marginTop: 0 }}>
          <h3>
            🧾 {t(lang, 'bill')}{' '}
            {bill.length > 0 && <span className="count-badge neutral">{totalItems}</span>}
          </h3>
          <div className="table-scroll bill-items">
              <table className="excel-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t(lang, 'name')}</th>
                    <th>{t(lang, 'salePrice')}</th>
                    <th>{t(lang, 'qty')}</th>
                    <th>{t(lang, 'disPercent')}</th>
                    <th>{t(lang, 'lineTotal')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {bill.map((i, idx) => (
                    <tr key={i.medicine_id}>
                      <td>{bill.length - idx}</td>
                      <td>{i.name}</td>
                      <td>
                        <input
                          className="qty-input price-input"
                          type="number"
                          min="0"
                          step="0.01"
                          value={i.unit_price}
                          onChange={(e) => setPrice(i.medicine_id, e.target.value)}
                          aria-label={t(lang, 'salePrice')}
                        />
                        {Number(i.unit_price) !== i.original_price && (
                          <div className="muted" style={{ fontSize: 11 }}>
                            <s>{fmt(i.original_price)}</s>
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="qty-stepper">
                          <button type="button" onClick={() => setQty(i.medicine_id, i.quantity - 1)}>
                            −
                          </button>
                          <input
                            className="qty-input"
                            type="number"
                            min="1"
                            step="1"
                            value={i.quantity}
                            onChange={(e) => setQty(i.medicine_id, Number(e.target.value))}
                          />
                          <button type="button" onClick={() => setQty(i.medicine_id, i.quantity + 1)}>
                            +
                          </button>
                        </div>
                      </td>
                      <td>
                        <input
                          className="qty-input dis-input"
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          value={i.discount_percent}
                          onChange={(e) => setDisPercent(i.medicine_id, e.target.value)}
                          aria-label={t(lang, 'disPercent')}
                        />
                      </td>
                      <td>{fmt(effectivePrice(i) * i.quantity)}</td>
                      <td>
                        <button className="btn-remove" onClick={() => removeItem(i.medicine_id)}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                  {bill.length === 0 &&
                    [1, 2, 3, 4, 5].map((n) => (
                      <tr key={n} className="excel-empty-row">
                        <td>{n}</td>
                        <td>{n === 1 ? t(lang, 'billEmpty') : ''}</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td></td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

          <div style={{ marginTop: 14 }}>
            <div className="field">
              <label>{t(lang, 'customer')}</label>
              <select
                className="field-select"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">{t(lang, 'walkIn')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="total-row" style={{ marginTop: 10 }}>
            <span>{t(lang, 'subtotal')}</span>
            <span>{fmt(subtotal)}</span>
          </div>
          <div className="total-row">
            <span>{t(lang, 'discount')}</span>
            <input
              className="discount-input"
              type="number"
              min="0"
              step="0.01"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
            />
          </div>
          <div className="total-row grand">
            <span>{t(lang, 'netTotal')}</span>
            <span className="grand-amount">
              {fmt(net)} {t(lang, 'currency')}
            </span>
          </div>
          <div className="total-row">
            <span>{t(lang, 'paidAmount')}</span>
            <input
              className="discount-input"
              type="number"
              min="0"
              step="0.01"
              placeholder={fmt(net)}
              value={paid}
              onChange={(e) => setPaid(e.target.value)}
            />
          </div>
          {duePreview > 0 && (
            <div className="total-row credit-preview">
              <span>
                {t(lang, 'dueAmount')} ({t(lang, 'credit')})
              </span>
              <span>
                {fmt(duePreview)} {t(lang, 'currency')}
              </span>
            </div>
          )}

          {error && <div className="error-box">{error}</div>}
          {msg && <div className="success-box">{msg}</div>}
          <button
            className="btn-save"
            style={{ width: '100%' }}
            onClick={complete}
            disabled={busy || bill.length === 0}
          >
            {busy ? t(lang, 'loading') : t(lang, 'completeSale')}
          </button>
          {bill.length > 0 && (
            <button
              className="btn-secondary"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                setBill([]);
                setDiscount('');
                setPaid('');
                setError('');
              }}
            >
              🗑️ {t(lang, 'clearBill')}
            </button>
          )}
          {lastSaleId && (
            <button
              className="btn-secondary"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => printSale(lastSaleId)}
            >
              🧾 {t(lang, 'printReceipt')}
            </button>
          )}
        </div>
      </div>

      <div className="panel">
        <h3>
          🧾 {t(lang, 'recentBills')} <span className="count-badge neutral">{recent.length}</span>
        </h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input
            className="field-select"
            style={{ flex: '1 1 220px' }}
            placeholder={t(lang, 'searchBillsPh')}
            value={billQuery}
            onChange={(e) => setBillQuery(e.target.value)}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted">{t(lang, 'fromDate')}</span>
            <input
              className="field-select"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted">{t(lang, 'toDate')}</span>
            <input
              className="field-select"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </label>
        </div>
        {recent.length === 0 ? (
          <p className="muted">—</p>
        ) : (
          <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'invoice')}</th>
                <th>{t(lang, 'customer')}</th>
                <th>{t(lang, 'seller')}</th>
                <th>{t(lang, 'lineTotal')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {recent.map((s) => {
                const soldQty = Number(s.items_sold || 0);
                const retQty = Number(s.items_returned || 0);
                const refunded = Number(s.refunded_total || 0);
                const fullyReturned = soldQty > 0 && retQty >= soldQty;
                const partiallyReturned = retQty > 0 && !fullyReturned;
                const displayTotal = Math.max(0, Number(s.net_total) - refunded);
                const due = Number(s.due_amount || 0);
                const isVoided = Number(s.voided || 0) === 1;
                return (
                  <tr key={s.id} style={fullyReturned || isVoided ? { opacity: 0.65 } : undefined}>
                    <td>
                      {s.invoice_no}
                      <span className="muted">
                        {' '}
                        · {String(s.sale_date).slice(0, 10)} {String(s.sale_date).slice(11, 16)}
                      </span>{' '}
                      {isVoided ? (
                        <span className="badge expired">🚫 {t(lang, 'voidedFull')}</span>
                      ) : fullyReturned ? (
                        <span className="badge returned">↩️ {t(lang, 'returnedFull')}</span>
                      ) : partiallyReturned ? (
                        <span className="badge warning">↩️ {t(lang, 'returnedPartial')}</span>
                      ) : null}
                    </td>
                    <td>{s.customer_name || t(lang, 'walkIn')}</td>
                    <td>{s.seller_name || '—'}</td>
                    <td>
                      {fmt(displayTotal)}
                      {due > 0 && (
                        <>
                          {' '}
                          <span className="badge warning">
                            {t(lang, 'credit')}: {fmt(due)}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn-secondary" onClick={() => printSale(s.id)}>
                          🧾 {t(lang, 'printReceipt')}
                        </button>
                        <button className="btn-secondary" onClick={() => openReturn(s.id)}>
                          👁️ {t(lang, 'viewBtn')}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {detail && (
        <div className="panel">
          <h3>
            🧾 {t(lang, 'billDetails')} — {detail.invoice_no}
            <span className="muted" style={{ fontSize: 14 }}>
              {' '}
              · {detail.customer_name || t(lang, 'walkIn')} · {t(lang, 'seller')}:{' '}
              {detail.seller_name || '—'} · {fmt(Number(detail.net_total))}{' '}
              {t(lang, 'currency')}
            </span>
          </h3>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'name')}</th>
                <th>{t(lang, 'salePrice')}</th>
                <th>{t(lang, 'soldQty')}</th>
                <th>{t(lang, 'returnedQty')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.items.map((it) => {
                const left = it.quantity - it.returned_quantity;
                const rq = Number(retQtys[it.item_id]) || 0;
                return (
                  <tr key={it.item_id}>
                    <td>
                      {it.medicine_name}
                      <span className="muted"> · {it.batch_no}</span>
                    </td>
                    <td>{fmt(Number(it.unit_price))}</td>
                    <td>{fmt(it.quantity)}</td>
                    <td>{fmt(it.returned_quantity)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="total-row">
            <span>{t(lang, 'paidTotal')}</span>
            <span>
              {fmt(Number(detail.paid_total || 0))} {t(lang, 'currency')}
            </span>
          </div>
          {detailDue > 0 && (
            <div className="total-row">
              <span>
                {t(lang, 'dueAmount')} ({t(lang, 'credit')})
              </span>
              <span>
                {fmt(detailDue)} {t(lang, 'currency')}
              </span>
            </div>
          )}
          {(detail.payments || []).map((p) => (
            <div className="total-row" key={p.id}>
              <span className="muted">
                💵 {String(p.created_at).slice(0, 10)} {String(p.created_at).slice(11, 16)}
              </span>
              <span>
                {fmt(Number(p.amount))} {t(lang, 'currency')}
              </span>
            </div>
          ))}

          {payError && <div className="error-box">{payError}</div>}
          {payMsg && <div className="success-box">{payMsg}</div>}

          {retError && <div className="error-box">{retError}</div>}
          {retMsg && <div className="success-box">{retMsg}</div>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn-secondary" onClick={() => setReceipt(detail)} disabled={retBusy}>
              🧾 {t(lang, 'printReceipt')}
            </button>
            {detail.voided_at ? (
              <span className="badge expired">🚫 {t(lang, 'voidedFull')}</span>
            ) : canManage && !detailAllReturned ? (
              <button
                className={voidArm ? 'btn-danger armed' : 'btn-danger'}
                onClick={submitVoid}
                disabled={retBusy}
              >
                {voidArm ? `⚠️ ${t(lang, 'confirmVoidQ')}` : `🚫 ${t(lang, 'voidBill')}`}
              </button>
            ) : null}
            <button className="btn-secondary" onClick={() => setDetail(null)} disabled={retBusy}>
              {t(lang, 'closeBtn')}
            </button>
          </div>
        </div>
      )}

      {receipt &&
        createPortal(
          <div id="receipt-print">
            {/* Header: pharmacy name / branch address / phone (from branch details). */}
            <div style={{ textAlign: 'center', marginBottom: 4 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>{t(lang, 'appName')}</div>
              {branch?.address && <div>{branch.address}</div>}
              {branch?.phone && <div>{branch.phone}</div>}
            </div>
            {/* SENAN-style title row (2026-11-23, his choice): time | boxed
                INVOICE | User (the seller who made the sale). Time is
                12-hour AM/PM, like the SENAN sample. */}
            <div className="rcpt-title-row">
              <span>{time12(String(receipt.sale_date).slice(11, 16))}</span>
              <span className="rcpt-invoice-box">{t(lang, 'invoice')}</span>
              <span>
                {t(lang, 'receiptUser')}: {receipt.seller_name || '—'}
              </span>
            </div>
            {/* SENAN-style two-column meta: Customer / Phone / Branch |
                Invoice No. / Date. */}
            <div className="rcpt-meta">
              <div>
                <div>
                  {t(lang, 'customer')}: {receipt.customer_name || t(lang, 'walkIn')}
                </div>
                {receipt.customer_phone && (
                  <div>
                    {t(lang, 'phone')}: {receipt.customer_phone}
                  </div>
                )}
                <div>
                  {t(lang, 'branch')}: {branch?.name || '—'}
                </div>
              </div>
              <div>
                <div>
                  {t(lang, 'invoiceNo')}: {receipt.invoice_no}
                </div>
                <div>
                  {t(lang, 'date')}: {String(receipt.sale_date).slice(0, 10)}
                </div>
              </div>
            </div>
            <table className="rcpt-table">
              <thead>
                <tr>
                  <th className="num">{t(lang, 'qtyCol')}</th>
                  <th className="num">{t(lang, 'bonus')}</th>
                  <th>{t(lang, 'productCol')}</th>
                  <th className="num">{t(lang, 'priceCol')}</th>
                  <th className="num">{t(lang, 'disPercent')}</th>
                  <th className="num">{t(lang, 'amountCol')}</th>
                </tr>
              </thead>
              <tbody>
                {receipt.items.map((it) => (
                  <tr key={it.item_id}>
                    <td className="num">{fmt(it.quantity)}</td>
                    <td className="num">0</td>
                    <td>{it.medicine_name}</td>
                    <td className="num">{fmt(Number(it.list_price ?? it.unit_price))}</td>
                    <td className="num">{Number(it.discount_percent || 0).toFixed(2)}</td>
                    <td className="num">{fmt(it.quantity * Number(it.unit_price))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>
                    {t(lang, 'noOfItems')}: {receipt.items.reduce((s, it) => s + Number(it.quantity), 0)}
                  </td>
                  <td></td>
                  <td className="num">0.00</td>
                  <td className="num">
                    {fmt(Number(receipt.total_amount))}
                  </td>
                </tr>
              </tfoot>
            </table>
            <div className="rcpt-totals">
              <div className="rcpt-row">
                <span>{t(lang, 'subtotal')}</span>
                <span>{fmt(Number(receipt.total_amount))}</span>
              </div>
              {Number(receipt.discount) > 0 && (
                <div className="rcpt-row">
                  <span>{t(lang, 'discount')}</span>
                  <span>−{fmt(Number(receipt.discount))}</span>
                </div>
              )}
              <div className="rcpt-row rcpt-net">
                <span>{t(lang, 'netTotal')}</span>
                <span>
                  {fmt(Number(receipt.net_total))} {t(lang, 'currency')}
                </span>
              </div>
              {Number(receipt.refunded_total || 0) > 0 && (
                <div className="rcpt-row">
                  <span>{t(lang, 'returnedFull')}</span>
                  <span>−{fmt(Number(receipt.refunded_total || 0))}</span>
                </div>
              )}
              <div className="rcpt-row">
                <span>{t(lang, 'cashReceived')}</span>
                <span>
                  {Number(receipt.paid_total || 0) > 0 ? fmt(Number(receipt.paid_total)) : ''}
                </span>
              </div>
              {Number(receipt.old_balance || 0) > 0 && (
                <div className="rcpt-row">
                  <span>{t(lang, 'oldBalance')}</span>
                  <span>{fmt(Number(receipt.old_balance))}</span>
                </div>
              )}
              <div className="rcpt-row rcpt-net">
                <span>{t(lang, 'netBalance')}</span>
                <span>
                  {fmt(Number(receipt.old_balance || 0) + Number(receipt.due_amount || 0))}
                </span>
              </div>
              {receipt.voided_at && (
                <div style={{ textAlign: 'center', fontWeight: 700, marginTop: 4 }}>
                  🚫 {t(lang, 'voidedFull')}
                </div>
              )}
            </div>
            <div style={{ marginTop: 8 }}>{t(lang, 'remarks')}: </div>
          </div>,
          document.body
        )}
    </>
  );
}

function SalesReturnPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<SaleRow[]>([]);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<SaleDetail | null>(null);
  const [retQtys, setRetQtys] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    const data = await api.get(`/sales${qs}`);
    setRows(data.sales as SaleRow[]);
  };
  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const open = async (id: string) => {
    setError('');
    setMsg('');
    setRetQtys({});
    try {
      const data = await api.get(`/sales/${id}`);
      setDetail(data.sale as SaleDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const submit = async () => {
    if (!detail) return;
    const items = detail.items
      .map((it) => ({ item_id: it.item_id, quantity: Number(retQtys[it.item_id]) || 0 }))
      .filter((x) => x.quantity > 0);
    if (items.length === 0) {
      setError(t(lang, 'nothingToReturn'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const prev = Number(detail.refunded_total || 0);
      const retRes = await api.post(`/sales/${detail.id}/return`, { items });
      const fresh = await api.get(`/sales/${detail.id}`);
      setDetail(fresh.sale as SaleDetail);
      setRetQtys({});
      const refunded = Number(retRes.refund_cash ?? Math.max(0, Number((fresh.sale as SaleDetail).refunded_total || 0) - prev));
      setMsg(`${t(lang, 'returnDone')} — ${fmt(refunded)} ${t(lang, 'currency')}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="dash-head">
        <h2>↩️ {t(lang, 'salesReturn')}</h2>
      </div>
      <div className="panel">
        <input
          className="search-input"
          placeholder={t(lang, 'searchBillsPh')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {error && <div className="error-box">{error}</div>}
        {msg && <div className="success-box">{msg}</div>}
        <div className="table-scroll excel-scroll">
          <table className="excel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t(lang, 'invoiceNo')}</th>
                <th>{t(lang, 'dateLabel')}</th>
                <th>{t(lang, 'customer')}</th>
                <th>{t(lang, 'medicines')}</th>
                <th>{t(lang, 'netTotal')}</th>
                <th>{t(lang, 'returnedQty')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.id} className="excel-row" onClick={() => open(r.id)}>
                  <td>{rows.length - idx}</td>
                  <td>{r.invoice_no}</td>
                  <td>{String(r.sale_date).slice(0, 10)}</td>
                  <td>{r.customer_name || t(lang, 'walkIn')}</td>
                  <td>{r.medicines_list || '—'}</td>
                  <td>{fmt(Number(r.net_total))}</td>
                  <td>{fmt(Number(r.items_returned || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}><div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <h3>
            {t(lang, 'salesReturn')}: {detail.invoice_no} · {detail.customer_name || t(lang, 'walkIn')}
          </h3>
          <div className="table-scroll">
            <table className="excel-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t(lang, 'name')}</th>
                  <th>{t(lang, 'batch')}</th>
                  <th>{t(lang, 'expiryDate')}</th>
                  <th>{t(lang, 'soldQty')}</th>
                  <th>{t(lang, 'returnedQty')}</th>
                  <th>{t(lang, 'qty')}</th>
                  <th>{t(lang, 'salePrice')}</th>
                  <th>{t(lang, 'returnQty')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it, idx) => {
                  const remaining = it.quantity - it.returned_quantity;
                  return (
                    <tr key={it.item_id}>
                      <td>{detail.items.length - idx}</td>
                      <td>{it.medicine_name}</td>
                      <td>{it.batch_no}</td>
                      <td>{String(it.expiry_date).slice(0, 10)}</td>
                      <td>{fmt(it.quantity)}</td>
                      <td>{fmt(it.returned_quantity)}</td>
                      <td><strong>{fmt(remaining)}</strong></td>
                      <td>{fmt(Number(it.unit_price))}</td>
                      <td>
                        {remaining > 0 ? (
                          <input
                            className="cell-input"
                            style={{ width: 64 }}
                            type="number"
                            min={0}
                            max={remaining}
                            value={retQtys[it.item_id] || ''}
                            onChange={(e) =>
                              setRetQtys((s) => ({ ...s, [it.item_id]: e.target.value }))
                            }
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button className="btn-save" style={{ marginTop: 12 }} onClick={submit} disabled={busy}>
            ↩️ {t(lang, 'salesReturn')}
          </button>
        </div></div>
      )}
    </>
  );
}

function PurchaseReturnPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<PurchaseRow[]>([]);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<PurchaseDetail | null>(null);
  const [retQtys, setRetQtys] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
    const data = await api.get(`/purchases${qs}`);
    setRows(data.purchases as PurchaseRow[]);
  };
  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const open = async (id: string) => {
    setError('');
    setMsg('');
    setRetQtys({});
    try {
      const data = await api.get(`/purchases/${id}`);
      setDetail(data.purchase as PurchaseDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const submit = async () => {
    if (!detail) return;
    const items = detail.items
      .map((it) => ({ purchase_item_id: it.id, quantity: Number(retQtys[it.id] || 0) }))
      .filter((x) => x.quantity > 0);
    if (items.length === 0) {
      setError(t(lang, 'returnQty'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await api.post(`/purchases/${detail.id}/return`, { items });
      setRetQtys({});
      await Promise.all([open(detail.id), load()]);
      setMsg(`✅ ${t(lang, 'returnDone')} — ${fmt(Number(data.returned_total))} ${t(lang, 'currency')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="dash-head">
        <h2>↩️ {t(lang, 'purchaseReturn')}</h2>
      </div>
      <div className="panel">
        <input
          className="search-input"
          placeholder={t(lang, 'searchPurchase')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {error && <div className="error-box">{error}</div>}
        {msg && <div className="success-box">{msg}</div>}
        <div className="table-scroll excel-scroll">
          <table className="excel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t(lang, 'invoiceNo')}</th>
                <th>{t(lang, 'dateLabel')}</th>
                <th>{t(lang, 'supplier')}</th>
                <th>{t(lang, 'medicines')}</th>
                <th>{t(lang, 'lineTotal')}</th>
                <th>{t(lang, 'returnedQty')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.id} className="excel-row" onClick={() => open(r.id)}>
                  <td>{rows.length - idx}</td>
                  <td>{r.invoice_no || '—'}</td>
                  <td>{String(r.purchase_date).slice(0, 10)}</td>
                  <td>{r.supplier_name || '—'}</td>
                  <td>{r.medicines_list || '—'}</td>
                  <td>{fmt(Number(r.total_amount) - Number(r.returned_total || 0))}</td>
                  <td>{fmt(Number(r.returned_total || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}><div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <h3>
            {t(lang, 'purchaseReturn')}: {detail.invoice_no || '—'} · {detail.supplier_name || '—'}
          </h3>
          <div className="table-scroll">
            <table className="excel-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t(lang, 'name')}</th>
                  <th>{t(lang, 'batch')}</th>
                  <th>{t(lang, 'expiryDate')}</th>
                  <th>{t(lang, 'boughtQty')}</th>
                  <th>{t(lang, 'returnedQty')}</th>
                  <th>{t(lang, 'quantity')}</th>
                  <th>{t(lang, 'purchasePrice')}</th>
                  <th>{t(lang, 'returnQty')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it, idx) => {
                  const remaining = Number(it.quantity) - Number(it.returned_quantity);
                  return (
                    <tr key={it.id}>
                      <td>{detail.items.length - idx}</td>
                      <td>{it.medicine_name}</td>
                      <td>{it.batch_no}</td>
                      <td>{String(it.expiry_date).slice(0, 10)}</td>
                      <td>{fmt(Number(it.quantity))}</td>
                      <td>{fmt(Number(it.returned_quantity))}</td>
                      <td><strong>{fmt(remaining)}</strong></td>
                      <td>{fmt(Number(it.purchase_price))}</td>
                      <td>
                        {remaining > 0 ? (
                          <input
                            className="cell-input"
                            style={{ width: 64 }}
                            type="number"
                            min={0}
                            max={remaining}
                            value={retQtys[it.id] || ''}
                            onChange={(e) => setRetQtys((s) => ({ ...s, [it.id]: e.target.value }))}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button className="btn-save" style={{ marginTop: 12 }} onClick={submit} disabled={busy}>
            ↩️ {t(lang, 'returnToSupplier')}
          </button>
        </div></div>
      )}
    </>
  );
}

function AddStockPage({ lang }: { lang: Lang }) {
  const [meds, setMeds] = useState<MedOption[]>([]);
  const [rows, setRows] = useState<PurchaseItemDraft[]>([
    { medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' },
  ]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get('/medicines')
      .then((data) => setMeds(data.medicines as MedOption[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const setRow = (idx: number, key: keyof PurchaseItemDraft, value: string) =>
    setRows((rs) =>
      rs.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [key]: value };
        if (key === 'medicine_id') {
          const m = meds.find((x) => x.id === value);
          next.sale_price = m ? String(m.sale_price ?? '') : '';
        }
        return next;
      })
    );

  const submit = async () => {
    const items = rows.filter((r) => r.medicine_id);
    if (items.length === 0) {
      setError(t(lang, 'searchMedicine'));
      return;
    }
    for (const r of items) {
      const pp = Number(r.purchase_price) || 0;
      const sp = r.sale_price !== '' ? Number(r.sale_price) : Number(meds.find((m) => m.id === r.medicine_id)?.sale_price) || 0;
      if (sp < pp) {
        const name = meds.find((m) => m.id === r.medicine_id)?.name || '';
        setError(`${t(lang, 'saleBelowCost')}: ${name} — ${fmt(sp)} < ${fmt(pp)}`);
        return;
      }
    }
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const total = items.reduce((sum, r) => sum + (Number(r.quantity) || 0) * (Number(r.purchase_price) || 0), 0);
      const data = await api.post('/purchases', {
        invoice_no: `ADD-${Date.now()}`,
        paid_amount: total,
        notes: 'Add Stock',
        items: items.map((r) => ({
          medicine_id: r.medicine_id,
          batch_no: r.batch_no.trim(),
          expiry_date: r.expiry_date,
          quantity: Number(r.quantity),
          purchase_price: r.purchase_price === '' ? 0 : Number(r.purchase_price),
          sale_price: r.sale_price === '' ? null : Number(r.sale_price),
        })),
      });
      setMsg(
        data.purchase.approval_status === 'pending'
          ? t(lang, 'sentForApproval')
          : `✅ ${t(lang, 'addStock')} — ${fmt(Number(data.purchase.total_amount))} ${t(lang, 'currency')}`
      );
      setRows([{ medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="dash-head">
        <h2>➕ {t(lang, 'addStock')}</h2>
      </div>
      <div className="panel">
        {error && <div className="error-box">{error}</div>}
        {msg && <div className="success-box">{msg}</div>}
        <div className="table-scroll">
          <table className="excel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t(lang, 'medicines')}</th>
                <th>{t(lang, 'batch')}</th>
                <th>{t(lang, 'expiryDate')}</th>
                <th>{t(lang, 'quantity')}</th>
                <th>{t(lang, 'purchasePrice')}</th>
                <th>{t(lang, 'salePrice')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx}>
                  <td>{idx + 1}</td>
                  <td>
                    <select
                      className="cell-input"
                      value={r.medicine_id}
                      onChange={(e) => setRow(idx, 'medicine_id', e.target.value)}
                    >
                      <option value="">—</option>
                      {meds.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input className="cell-input" style={{ width: 80 }} value={r.batch_no} onChange={(e) => setRow(idx, 'batch_no', e.target.value)} />
                  </td>
                  <td>
                    <input className="cell-input" type="date" value={r.expiry_date} onChange={(e) => setRow(idx, 'expiry_date', e.target.value)} />
                  </td>
                  <td>
                    <input className="cell-input" style={{ width: 64 }} type="number" min={1} value={r.quantity} onChange={(e) => setRow(idx, 'quantity', e.target.value)} />
                  </td>
                  <td>
                    <input className="cell-input" style={{ width: 80 }} type="number" min={0} step="0.01" value={r.purchase_price} onChange={(e) => setRow(idx, 'purchase_price', e.target.value)} />
                  </td>
                  <td>
                    <input className="cell-input" style={{ width: 80 }} type="number" min={0} step="0.01" value={r.sale_price} onChange={(e) => setRow(idx, 'sale_price', e.target.value)} />
                  </td>
                  <td>
                    {rows.length > 1 && (
                      <button className="btn-danger" onClick={() => setRows((rs) => rs.filter((_, i) => i !== idx))}>
                        ✕
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
          <button
            className="btn"
            onClick={() =>
              setRows((rs) => [...rs, { medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' }])
            }
          >
            ➕ {t(lang, 'addItem')}
          </button>
          <button className="btn-save" onClick={submit} disabled={busy}>
            💾 {t(lang, 'addStock')}
          </button>
        </div>
      </div>
    </>
  );
}

function CustomerVoucherPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [sales, setSales] = useState<CustomerHistorySale[]>([]);
  const [paySaleId, setPaySaleId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const data = await api.get('/customers');
    setRows(data.customers as Customer[]);
  };
  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const open = async (c: Customer) => {
    setError('');
    setMsg('');
    setPaySaleId('');
    setSelected(c);
    try {
      const data = await api.get(`/customers/${c.id}/history`);
      setSales(data.sales as CustomerHistorySale[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const submit = async () => {
    if (!selected || !paySaleId) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t(lang, 'paidAmount'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.post(`/sales/${paySaleId}/payment`, { amount });
      setMsg(`✅ ${t(lang, 'paymentRecorded')} — ${fmt(amount)} ${t(lang, 'currency')}`);
      setPayAmount('');
      setPaySaleId('');
      await load();
      const data = await api.get(`/customers/${selected.id}/history`);
      setSales(data.sales as CustomerHistorySale[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  const shown = rows.filter(
    (r) => !query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase()) || (r.phone || '').includes(query.trim())
  );

  return (
    <>
      <div className="dash-head">
        <h2>🧾 {t(lang, 'customerVoucher')}</h2>
      </div>
      <div className="panel">
        <input className="search-input" placeholder={t(lang, 'search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        {error && <div className="error-box">{error}</div>}
        {msg && <div className="success-box">{msg}</div>}
        <div className="table-scroll excel-scroll">
          <table className="excel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t(lang, 'customer')}</th>
                <th>{t(lang, 'phone')}</th>
                <th>{t(lang, 'due')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, idx) => (
                <tr key={r.id} className="excel-row" onClick={() => open(r)}>
                  <td>{shown.length - idx}</td>
                  <td>{r.name}</td>
                  <td>{r.phone || '—'}</td>
                  <td>{fmt(Number(r.due_total || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {selected && (
        <div className="modal-overlay" onClick={() => setSelected(null)}><div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <h3>
            {t(lang, 'customerVoucher')}: {selected.name} · {t(lang, 'due')}: {fmt(sales.reduce((sum, x) => sum + Number(x.due_amount || 0), 0))} {t(lang, 'currency')}
          </h3>
          <div className="table-scroll">
            <table className="excel-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t(lang, 'invoiceNo')}</th>
                  <th>{t(lang, 'dateLabel')}</th>
                  <th>{t(lang, 'netTotal')}</th>
                  <th>{t(lang, 'paidAmount')}</th>
                  <th>{t(lang, 'due')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s, idx) => {
                  const due = Number(s.due_amount || 0);
                  return (
                    <tr key={s.id}>
                      <td>{sales.length - idx}</td>
                      <td>{s.invoice_no}</td>
                      <td>{String(s.sale_date).slice(0, 10)}</td>
                      <td>{fmt(Number(s.net_total))}</td>
                      <td>{fmt(Number(s.paid_total || 0))}</td>
                      <td>{due > 0 ? <span className="badge warning">{fmt(due)}</span> : '—'}</td>
                      <td>
                        {due > 0 && !s.voided && (
                          <button
                            className="btn-secondary"
                            onClick={() => {
                              setPaySaleId(s.id);
                              setPayAmount(String(due));
                            }}
                          >
                            💵 {t(lang, 'recordPayment')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td colSpan={3}><strong>{t(lang, 'total')}</strong></td><td><strong>{fmt(sales.reduce((sum, x) => sum + Number(x.net_total || 0), 0))}</strong></td><td><strong>{fmt(sales.reduce((sum, x) => sum + Number(x.paid_total || 0), 0))}</strong></td><td><strong>{fmt(sales.reduce((sum, x) => sum + Number(x.due_amount || 0), 0))}</strong></td><td></td></tr></tfoot>
            </table>
          </div>
          {paySaleId && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
              <input
                className="cell-input"
                style={{ width: 160 }}
                type="number"
                min="0"
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder={t(lang, 'paidAmount')}
              />
              <button className="btn-save" onClick={submit} disabled={busy}>
                💵 {t(lang, 'recordPayment')}
              </button>
            </div>
          )}
        </div></div>
      )}
    </>
  );
}

function CompanyVoucherPage({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<SupplierDetail | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const data = await api.get('/suppliers');
    setRows(data.suppliers as SupplierRow[]);
  };
  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const open = async (id: string) => {
    setError('');
    setMsg('');
    setPayAmount('');
    try {
      const data = await api.get(`/suppliers/${id}`);
      setDetail(data.supplier as SupplierDetail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const submit = async () => {
    if (!detail) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t(lang, 'paidAmount'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.post(`/suppliers/${detail.id}/payment`, { amount });
      setPayAmount('');
      await load();
      const data = await api.get(`/suppliers/${detail.id}`);
      setDetail(data.supplier as SupplierDetail);
      setMsg(`✅ ${t(lang, 'paymentRecorded')} — ${fmt(amount)} ${t(lang, 'currency')}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  const shown = rows.filter(
    (r) => !query.trim() || r.name.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <>
      <div className="dash-head">
        <h2>🧾 {t(lang, 'companyVoucher')}</h2>
      </div>
      <div className="panel">
        <input className="search-input" placeholder={t(lang, 'searchSupplier')} value={query} onChange={(e) => setQuery(e.target.value)} />
        {error && <div className="error-box">{error}</div>}
        {msg && <div className="success-box">{msg}</div>}
        <div className="table-scroll excel-scroll">
          <table className="excel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t(lang, 'supplier')}</th>
                <th>{t(lang, 'phone')}</th>
                <th>{t(lang, 'due')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r, idx) => (
                <tr key={r.id} className="excel-row" onClick={() => open(r.id)}>
                  <td>{shown.length - idx}</td>
                  <td>{r.name}</td>
                  <td>{r.phone || '—'}</td>
                  <td>{fmt(Number(r.due_total || 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}><div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <h3>
            {t(lang, 'companyVoucher')}: {detail.name} · {t(lang, 'due')}: {fmt(Number(detail.due_total))} {t(lang, 'currency')}
          </h3>
          {Number(detail.due_total) !== 0 && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="cell-input"
                style={{ width: 160 }}
                type="number"
                min="0"
                step="0.01"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder={t(lang, 'paidAmount')}
              />
              <button className="btn-save" onClick={submit} disabled={busy}>
                💵 {Number(detail.due_total) < 0 ? t(lang, 'recordRefundReceived') : t(lang, 'recordPayment')}
              </button>
            </div>
          )}
          {detail.payments.length > 0 && (
            <>
              <h4>{t(lang, 'paymentsHistory')}</h4>
              <table className="excel-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t(lang, 'dateLabel')}</th>
                    <th>{t(lang, 'paidAmount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.payments.map((p, idx) => (
                    <tr key={p.id}>
                      <td>{detail.payments.length - idx}</td>
                      <td>{String(p.created_at).slice(0, 10)}</td>
                      <td>{fmt(Number(p.amount))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td></td><td><strong>{t(lang, 'total')}</strong></td><td><strong>{fmt(detail.payments.reduce((sum, p) => sum + Number(p.amount), 0))}</strong></td></tr></tfoot>
              </table>
            </>
          )}
        </div></div>
      )}
    </>
  );
}

function AvailableStockPage({ lang }: { lang: Lang }) {
  const [batches, setBatches] = useState<ExpiryBatch[]>([]);
  const [stock, setStock] = useState<StockRow[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.get('/stock/all-batches'), api.get('/stock')])
      .then(([b, s]) => {
        setBatches(b.batches as ExpiryBatch[]);
        setStock(s.stock as StockRow[]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const salePrice = (medicineId: string) =>
    Number(stock.find((r) => r.medicine_id === medicineId)?.sale_price || 0);
  const shown = [...batches]
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .filter(
    (b) =>
      !query.trim() ||
      b.medicine_name.toLowerCase().includes(query.trim().toLowerCase()) ||
      (b.barcode || '').includes(query.trim()) ||
      b.batch_no.toLowerCase().includes(query.trim().toLowerCase())
  );
  const totalQty = shown.filter((b) => b.level !== 'expired').reduce((sum, b) => sum + Number(b.quantity_on_hand), 0);
  const totalValue = shown.filter((b) => b.level !== 'expired').reduce(
    (sum, b) => sum + Number(b.quantity_on_hand) * Number(b.purchase_price || 0),
    0
  );

  return (
    <>
      <div className="dash-head">
        <h2>📋 {t(lang, 'availableStockReport')}</h2>
      </div>
      <div className="panel">
        <input
          className="search-input"
          placeholder={t(lang, 'searchMedicine')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {error && <div className="error-box">{error}</div>}
        <div className="table-scroll excel-scroll">
          <table className="excel-table">
            <thead>
              <tr>
                <th>#</th>
                <th>{t(lang, 'medicines')}</th>
                <th>{t(lang, 'batch')}</th>
                <th>{t(lang, 'expiryDate')}</th>
                <th>{t(lang, 'quantity')}</th>
                <th>{t(lang, 'purchasePrice')}</th>
                <th>{t(lang, 'salePrice')}</th>
                <th>{t(lang, 'lineTotal')}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((b, idx) => (
                <tr key={b.batch_id}>
                  <td>{shown.length - idx}</td>
                  <td>{b.medicine_name}</td>
                  <td>{b.batch_no}</td>
                  <td>
                    {String(b.expiry_date).slice(0, 10)}
                    {b.level === 'expired' && <span className="badge expired"> {t(lang, 'expired')}</span>}
                  </td>
                  <td><strong>{fmt(Number(b.quantity_on_hand))}</strong></td>
                  <td>{fmt(Number(b.purchase_price || 0))}</td>
                  <td>{fmt(salePrice(b.medicine_id))}</td>
                  <td>{fmt(Number(b.quantity_on_hand) * Number(b.purchase_price || 0))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}><strong>{t(lang, 'total')}</strong></td>
                <td><strong>{fmt(totalQty)}</strong></td>
                <td></td>
                <td></td>
                <td><strong>{fmt(totalValue)} {t(lang, 'currency')}</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}

function SuppliersPage({ lang }: { lang: Lang }) {
  const [list, setList] = useState<SupplierRow[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [supDate, setSupDate] = useState(todayStr());
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [detail, setDetail] = useState<SupplierDetail | null>(null);
  const [billDetail, setBillDetail] = useState<PurchaseDetail | null>(null);
  const [billError, setBillError] = useState('');
  const [eName, setEName] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eAddress, setEAddress] = useState('');
  const [eDate, setEDate] = useState('');
  const [editMsg, setEditMsg] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMsg, setPayMsg] = useState('');
  const [payError, setPayError] = useState('');
  const [supFormOpen, setSupFormOpen] = useState(false);
  const [scrollToDetail, setScrollToDetail] = useState(false);
  const [delArm, setDelArm] = useState('');
  const detailRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    const data = await api.get('/suppliers');
    setList(data.suppliers as SupplierRow[]);
  };
  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  // After an Edit click from the list, bring the account panel (with the
  // edit form) into view once it has loaded. Refreshes after a save or a
  // payment do not scroll — the flag is only set by the Edit button.
  useEffect(() => {
    if (detail && scrollToDetail) {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setScrollToDetail(false);
    }
  }, [detail, scrollToDetail]);

  const editFromList = (id: string) => {
    setScrollToDetail(true);
    openDetail(id);
  };

  const doDelete = async (id: string) => {
    setError('');
    setMsg('');
    try {
      await api.del(`/suppliers/${id}`);
      setMsg(`✅ ${t(lang, 'supplierDeleted')}`);
      setDelArm('');
      if (detail && detail.id === id) setDetail(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
      setDelArm('');
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!validPhone(phone)) {
      setError(t(lang, 'phoneInvalid'));
      return;
    }
    try {
      await api.post('/suppliers', {
        name: name.trim(),
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        date_added: supDate,
      });
      setMsg(`✅ ${t(lang, 'supplierAdded')}`);
      setName('');
      setPhone('');
      setAddress('');
      setSupDate(todayStr());
      setSupFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const openDetail = async (id: string) => {
    setBillDetail(null);
    setBillError('');
    setPayMsg('');
    setPayError('');
    setEditMsg('');
    setPayAmount('');
    try {
      const data = await api.get(`/suppliers/${id}`);
      const s = data.supplier as SupplierDetail;
      setDetail(s);
      setEName(s.name);
      setEPhone(s.phone || '');
      setEAddress(s.address || '');
      setEDate(String(s.created_at).slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const openBill = async (id: string, due?: number) => {
    setBillError('');
    try {
      const data = await api.get(`/purchases/${id}`);
      setBillDetail({ ...(data.purchase as PurchaseDetail), due_amount: due } as PurchaseDetail);
    } catch (err) {
      setBillError(err instanceof Error ? err.message : 'Error');
    }
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setEditMsg('');
    if (!validPhone(ePhone)) {
      setEditMsg(t(lang, 'phoneInvalid'));
      return;
    }
    try {
      await api.put(`/suppliers/${detail.id}`, {
        name: eName.trim(),
        phone: ePhone.trim() || undefined,
        address: eAddress.trim() || undefined,
        date_added: eDate,
      });
      setEditMsg(`✅ ${t(lang, 'saved')}`);
      await Promise.all([load(), openDetail(detail.id)]);
    } catch (err) {
      setEditMsg(err instanceof Error ? err.message : 'Error');
    }
  };

  const recordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setPayMsg('');
    setPayError('');
    const amount = Number(payAmount);
    if (!payAmount || !Number.isFinite(amount) || amount <= 0) {
      setPayError(t(lang, 'paidAmount'));
      return;
    }
    try {
      await api.post(`/suppliers/${detail.id}/payment`, { amount });
      setPayMsg(`✅ ${t(lang, 'paymentRecorded')}`);
      setPayAmount('');
      await Promise.all([load(), openDetail(detail.id)]);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Error');
    }
  };

  const shown = list.filter(
    (s) => !query.trim() || s.name.toLowerCase().includes(query.trim().toLowerCase())
  );
  const totalPurchased = list.reduce((s, r) => s + Number(r.purchases_total || 0), 0);
  const totalPaid = list.reduce((s, r) => s + Number(r.paid_total || 0), 0);
  // Signed dues must not cancel each other out in the header: what the
  // pharmacy owes is one figure, what suppliers owe it (credit) another.
  const totalDue = list.reduce((s, r) => s + Math.max(0, Number(r.due_total || 0)), 0);
  const totalCredit = list.reduce((s, r) => s + Math.max(0, -Number(r.due_total || 0)), 0);

  return (
    <>
      <div className="dash-head">
        <h2>
          {t(lang, 'suppliers')} <span className="count-badge neutral">{list.length}</span>
        </h2>
        {!supFormOpen && (
          <button
            className="btn-primary"
            style={{ width: 'auto', marginTop: 0 }}
            onClick={() => {
              setError('');
              setMsg('');
              setSupFormOpen(true);
            }}
          >
            🏭 {t(lang, 'addSupplier')}
          </button>
        )}
      </div>
      <div className="cards dash-cards">
        <div className="card dash-card accent-blue">
          <div className="card-top">
            <span className="card-icon">🏭</span>
            <span className="card-label">{t(lang, 'suppliers')}</span>
          </div>
          <div className="card-value">{fmt(list.length)}</div>
        </div>
        <div className="card dash-card accent-purple">
          <div className="card-top">
            <span className="card-icon">📦</span>
            <span className="card-label">{t(lang, 'totalPurchased')}</span>
          </div>
          <div className="card-value">{fmt(totalPurchased)}</div>
          <div className="card-sub">{t(lang, 'currency')}</div>
        </div>
        <div className="card dash-card accent-teal">
          <div className="card-top">
            <span className="card-icon">💵</span>
            <span className="card-label">{t(lang, 'paidAmount')}</span>
          </div>
          <div className="card-value">{fmt(totalPaid)}</div>
          <div className="card-sub">{t(lang, 'currency')}</div>
        </div>
        <div className="card dash-card accent-amber">
          <div className="card-top">
            <span className="card-icon">⚠️</span>
            <span className="card-label">{t(lang, 'due')}</span>
          </div>
          <div className="card-value">{fmt(totalDue)}</div>
          <div className="card-sub">
            {t(lang, 'currency')} · {t(lang, 'credit')}: {fmt(totalCredit)}
          </div>
        </div>
      </div>
      {msg && <div className="success-box">{msg}</div>}
      {error && <div className="error-box">{error}</div>}

      {supFormOpen && (
      <div className="panel">
        <h3>🏭 {t(lang, 'addSupplier')}</h3>
        <form onSubmit={add}>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'name')} *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>{t(lang, 'phone')}</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={10} inputMode="numeric" />
            </div>
            <div className="field">
              <label>{t(lang, 'address')}</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="field">
              <label>{t(lang, 'dateAdded')}</label>
              <input type="date" value={supDate} onChange={(e) => setSupDate(e.target.value)} />
            </div>
          </div>
          <button className="btn-secondary" type="submit">
            {t(lang, 'save')}
          </button>{' '}
          <button className="btn-secondary" type="button" onClick={() => setSupFormOpen(false)}>
            {t(lang, 'cancel')}
          </button>
        </form>
      </div>
      )}

      <div className="panel">
        <input
          className="search-input"
          placeholder={t(lang, 'searchSupplier')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{t(lang, 'name')}</th>
                <th>{t(lang, 'phone')}</th>
                <th>{t(lang, 'billsCount')}</th>
                <th>{t(lang, 'paidBills')}</th>
                <th>{t(lang, 'dueBills')}</th>
                <th>{t(lang, 'totalPurchased')}</th>
                <th>{t(lang, 'paidAmount')}</th>
                <th>{t(lang, 'due')}</th>
                <th>{t(lang, 'dateAdded')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td>{s.phone || '—'}</td>
                  <td>{fmt(Number(s.bills_count || 0))}</td>
                  <td>{fmt(Number(s.paid_bills_count || 0))}</td>
                  <td>{fmt(Number(s.due_bills_count || 0))}</td>
                  <td>{fmt(Number(s.purchases_total))}</td>
                  <td>{fmt(Number(s.paid_total))}</td>
                  <td>
                    {Number(s.due_total) > 0 ? (
                      <span className="badge warning">
                        {t(lang, 'due')}: {fmt(Number(s.due_total))}
                      </span>
                    ) : Number(s.due_total) < 0 ? (
                      <span className="badge ok">
                        {t(lang, 'credit')}: {fmt(Math.abs(Number(s.due_total)))}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{String(s.created_at).slice(0, 10)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn small supplier-edit-btn" onClick={() => editFromList(s.id)}>
                      {'✏️'}
                    </button>{' '}
                    <button className="btn small supplier-account-btn" onClick={() => openDetail(s.id)}>
                      {t(lang, 'supplierAccount')}
                    </button>{' '}
                    {delArm === s.id ? (
                      <button className="btn small btn-danger supplier-delete-btn armed" onClick={() => doDelete(s.id)}>
                        {t(lang, 'confirmDeleteIt')}
                      </button>
                    ) : (
                      <button
                        className="btn small btn-danger supplier-delete-btn"
                        onClick={() => {
                          setError('');
                          setMsg('');
                          setDelArm(s.id);
                        }}
                      >
                        {'🗑️'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={10} className="muted">
                    {t(lang, 'noResults')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="panel" ref={detailRef}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>
              {t(lang, 'supplierAccount')}: {detail.name}
            </h3>
            <button className="btn small" onClick={() => setDetail(null)}>
              ✕
            </button>
          </div>
          <div className="detail-stats">
            <div className="detail-stat">
              <span className="detail-stat-label">{t(lang, 'billsCount')}</span>
              <span className="detail-stat-value">{fmt(detail.purchases.length)}</span>
            </div>
            {(() => {
              // Same oldest-first order as the server list count
              // (purchase_date, created_at, id), so the paid/due bill
              // numbers here always match the Suppliers list — sorting
              // by date alone left same-day bills in reverse order.
              const oldestFirst = [...detail.purchases].sort((a, b) =>
                String(a.purchase_date).localeCompare(String(b.purchase_date)) ||
                String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
                String(a.id).localeCompare(String(b.id))
              );
              let cum = 0;
              let paidBills = 0;
              for (const p of oldestFirst) {
                cum += Number(p.total_amount) - Number(p.returned_total || 0);
                if (cum <= Number(detail.paid_total) + 0.005) paidBills += 1;
              }
              return (
                <>
                  <div className="detail-stat">
                    <span className="detail-stat-label">{t(lang, 'paidBills')}</span>
                    <span className="detail-stat-value">{fmt(paidBills)}</span>
                  </div>
                  <div className="detail-stat">
                    <span className="detail-stat-label">{t(lang, 'dueBills')}</span>
                    <span className="detail-stat-value">{fmt(detail.purchases.length - paidBills)}</span>
                  </div>
                </>
              );
            })()}
            <div className="detail-stat">
              <span className="detail-stat-label">{t(lang, 'totalPurchased')}</span>
              <span className="detail-stat-value">
                {fmt(Number(detail.purchases_total))} {t(lang, 'currency')}
              </span>
            </div>
            <div className="detail-stat">
              <span className="detail-stat-label">{t(lang, 'paidAmount')}</span>
              <span className="detail-stat-value">
                {fmt(Number(detail.paid_total))} {t(lang, 'currency')}
              </span>
            </div>
            <div className="detail-stat">
              <span className="detail-stat-label">
                {Number(detail.due_total) < 0 ? t(lang, 'credit') : t(lang, 'due')}
              </span>
              <span
                className={`detail-stat-value ${Number(detail.due_total) > 0 ? 'qty-low' : ''}`}
              >
                {fmt(Math.abs(Number(detail.due_total)))} {t(lang, 'currency')}
              </span>
            </div>
          </div>

          <form onSubmit={saveEdit}>
            <div className="form-grid">
              <div className="field">
                <label>{t(lang, 'name')} *</label>
                <input value={eName} onChange={(e) => setEName(e.target.value)} />
              </div>
              <div className="field">
                <label>{t(lang, 'phone')}</label>
                <input value={ePhone} onChange={(e) => setEPhone(e.target.value)} maxLength={10} inputMode="numeric" />
              </div>
              <div className="field">
                <label>{t(lang, 'address')}</label>
                <input value={eAddress} onChange={(e) => setEAddress(e.target.value)} />
              </div>
              <div className="field">
                <label>{t(lang, 'dateAdded')}</label>
                <input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} />
              </div>
            </div>
            <button className="btn-secondary" type="submit">
              {t(lang, 'save')}
            </button>
            {editMsg && <span style={{ marginInlineStart: 10 }}>{editMsg}</span>}
          </form>


          {detail.payments.length > 0 && (
            <>
              <h4>{t(lang, 'paymentsHistory')}</h4>
              <div className="table-scroll" style={{ maxHeight: 220, overflowY: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t(lang, 'date')}</th>
                    <th>{t(lang, 'paidAmount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.payments.map((p) => (
                    <tr key={p.id}>
                      <td>{String(p.created_at).slice(0, 10)}</td>
                      <td>{fmt(Number(p.amount))}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td><strong>{t(lang, 'total')}</strong></td><td><strong>{fmt(detail.payments.reduce((sum, x) => sum + Number(x.amount || 0), 0))}</strong></td></tr></tfoot>
              </table>
              </div>
            </>
          )}

          <h4>{t(lang, 'purchasesHistory')}</h4>
          <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{t(lang, 'invoiceNo')}</th>
                <th>{t(lang, 'date')}</th>
                <th>{t(lang, 'medicineTypes')}</th>
                <th>{t(lang, 'quantity')}</th>
                <th>{t(lang, 'netTotal')}</th>
                <th>{t(lang, 'paidAmount')}</th>
                <th>{t(lang, 'due')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {detail.purchases.map((p) => {
                const netP = Number(p.total_amount) - Number(p.returned_total || 0);
                // Later Company Voucher payments allocate oldest-bill-first:
                // total paid (paid_total) covers bills in date order, so a
                // bill's due is what remains after earlier bills are covered.
                const oldestFirst = [...detail.purchases].sort((a, b) =>
                  String(a.purchase_date).localeCompare(String(b.purchase_date)) ||
                  String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
                  String(a.id).localeCompare(String(b.id))
                );
                let paidLeft = Number(detail.paid_total);
                let allocatedPaid = 0;
                for (const b of oldestFirst) {
                  const billNet = Math.max(0, Number(b.total_amount) - Number(b.returned_total || 0));
                  const alloc = Math.max(0, Math.min(billNet, paidLeft));
                  if (b.id === p.id) allocatedPaid = alloc;
                  paidLeft -= alloc;
                }
                const dueP = Math.max(0, Math.round((netP - allocatedPaid) * 100) / 100);
                return (
                  <tr key={p.id} onClick={() => openBill(p.id, dueP)} style={{ cursor: 'pointer' }}>
                    <td>
                      {p.invoice_no || '—'}{' '}
                      {Number(p.returned_total || 0) > 0 && (
                        <span className="badge warning">↩️ {t(lang, 'returnedPartial')}</span>
                      )}
                      {p.approval_status === 'pending' && (
                        <span className="badge warning">{t(lang, 'pendingApproval')}</span>
                      )}
                      {p.approval_status === 'rejected' && (
                        <span className="badge expired">{t(lang, 'rejectedLabel')}</span>
                      )}
                    </td>
                    <td>{String(p.purchase_date).slice(0, 10)}</td>
                    <td>{fmt(Number(p.medicines_count || 0))}</td>
                    <td>{fmt(Number(p.total_quantity || 0))}</td>
                    <td>{fmt(netP)}</td>
                    <td>{fmt(Number(p.paid_amount))}</td>
                    <td className={dueP > 0 ? 'qty-low' : 'muted'}>{dueP > 0 ? fmt(dueP) : '—'}</td>
                    <td>
                      <button
                        className="btn small action-account-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          openBill(p.id, dueP);
                        }}
                      >
                        {t(lang, 'purchaseDetails')}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {detail.purchases.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted">
                    {t(lang, 'noResults')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          {billError && <div className="error-box">{billError}</div>}
          {billDetail && (
            <div className="modal-overlay" onClick={() => setBillDetail(null)}><div className="modal-box" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>
                  {t(lang, 'purchaseDetails')}: {billDetail.invoice_no || '—'} ·{' '}
                  {billDetail.supplier_name || detail.name}
                </h3>
                <button className="btn small" onClick={() => setBillDetail(null)}>
                  ✕
                </button>
              </div>
              <p className="muted">
                {t(lang, 'dateLabel')}: {String(billDetail.purchase_date).slice(0, 10)}
                {billDetail.supplier_phone ? ` · ${t(lang, 'phone')}: ${billDetail.supplier_phone}` : ''}
                {billDetail.supplier_address ? ` · ${t(lang, 'address')}: ${billDetail.supplier_address}` : ''}
              </p>
              <div className="detail-stats">
                <div className="detail-stat">
                  <span className="detail-stat-label">{t(lang, 'medicineTypes')}</span>
                  <span className="detail-stat-value">
                    {fmt(new Set(billDetail.items.map((it) => it.medicine_id)).size)}
                  </span>
                </div>
                <div className="detail-stat">
                  <span className="detail-stat-label">{t(lang, 'quantity')}</span>
                  <span className="detail-stat-value">
                    {fmt(billDetail.items.reduce((sum, it) => sum + Number(it.quantity), 0))}
                  </span>
                </div>
                <div className="detail-stat">
                  <span className="detail-stat-label">{t(lang, 'netTotal')}</span>
                  <span className="detail-stat-value">
                    {fmt(Number(billDetail.total_amount) - Number(billDetail.returned_total || 0))}{' '}
                    {t(lang, 'currency')}
                  </span>
                </div>
                <div className="detail-stat">
                  <span className="detail-stat-label">{t(lang, 'paidAmount')}</span>
                  <span className="detail-stat-value">
                    {fmt(Number(billDetail.paid_amount))} {t(lang, 'currency')}
                  </span>
                </div>
                <div className="detail-stat">
                  <span className="detail-stat-label">{t(lang, 'due')}</span>
                  <span className="detail-stat-value">
                    {fmt(Number(billDetail.due_amount || 0))}{' '}
                    {t(lang, 'currency')}
                  </span>
                </div>
              </div>
              {billDetail.notes && (
                <p>
                  {t(lang, 'remarks')}: {billDetail.notes}
                </p>
              )}
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t(lang, 'name')}</th>
                      <th>{t(lang, 'genericName')}</th>
                      <th>{t(lang, 'company')}</th>
                      <th>{t(lang, 'barcodeLabel')}</th>
                      <th>{t(lang, 'batch')}</th>
                      <th>{t(lang, 'expiryDate')}</th>
                      <th>{t(lang, 'quantity')}</th>
                      <th>{t(lang, 'returnedQty')}</th>
                      <th>{t(lang, 'remaining')}</th>
                      <th>{t(lang, 'purchasePrice')}</th>
                      <th>{t(lang, 'salePrice')}</th>
                      <th>{t(lang, 'lineTotal')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billDetail.items.map((it) => (
                      <tr key={it.id}>
                        <td>{it.medicine_name}</td>
                        <td>{it.generic_name || '—'}</td>
                        <td>{it.company || '—'}</td>
                        <td>{it.barcode || '—'}</td>
                        <td>{it.batch_no}</td>
                        <td>{String(it.expiry_date).slice(0, 10)}</td>
                        <td>{fmt(Number(it.quantity))}</td>
                        <td>{Number(it.returned_quantity) ? fmt(Number(it.returned_quantity)) : '—'}</td>
                        <td>{fmt(Number(it.quantity) - Number(it.returned_quantity || 0))}</td>
                        <td>{fmt(Number(it.purchase_price))}</td>
                        <td>
                          {fmt(Number(it.sale_price ?? it.medicine_sale_price ?? 0))}
                        </td>
                        <td>{fmt(Number(it.quantity) * Number(it.purchase_price))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div></div>
          )}
        </div>
      )}
    </>
  );
}

function PurchasesPage({ lang }: { lang: Lang }) {
  const [meds, setMeds] = useState<MedOption[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [paid, setPaid] = useState('');
  const [rows, setRows] = useState<PurchaseItemDraft[]>([
    { medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' },
  ]);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [supMsg, setSupMsg] = useState('');
  const [supError, setSupError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [delArm, setDelArm] = useState('');
  const [listError, setListError] = useState('');
  const [listMsg, setListMsg] = useState('');
  const [purQuery, setPurQuery] = useState('');
  const [purFrom, setPurFrom] = useState('');
  const [purTo, setPurTo] = useState('');
  const [detail, setDetail] = useState<PurchaseDetail | null>(null);
  const [retQtys, setRetQtys] = useState<Record<string, string>>({});
  const [retError, setRetError] = useState('');
  const [retMsg, setRetMsg] = useState('');
  const [retBusy, setRetBusy] = useState(false);
  const [supFormOpen, setSupFormOpen] = useState(false);
  // The boss's reason, shown while a rejected purchase is being fixed.
  const [editNote, setEditNote] = useState('');

  const loadSuppliers = async () => {
    const data = await api.get('/suppliers');
    setSuppliers(data.suppliers as Supplier[]);
  };
  const loadPurchases = async () => {
    const params = new URLSearchParams();
    if (purQuery.trim()) params.set('q', purQuery.trim());
    if (purFrom) params.set('from', purFrom);
    if (purTo) params.set('to', purTo);
    const qs = params.toString();
    const data = await api.get(`/purchases${qs ? `?${qs}` : ''}`);
    setPurchases(data.purchases as PurchaseRow[]);
  };

  useEffect(() => {
    api
      .get('/medicines')
      .then((data) => setMeds(data.medicines as MedOption[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    loadSuppliers().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
    loadPurchases().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const resetForm = () => {
    setRows([{ medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' }]);
    setInvoiceNo('');
    setPaid('');
    setSupplierId('');
    setEditingId('');
    setEditNote('');
  };

  const startEdit = async (p: PurchaseRow) => {
    setError('');
    setMsg('');
    setListError('');
    setListMsg('');
    try {
      const data = await api.get(`/purchases/${p.id}`);
      const pur = data.purchase as {
        supplier_id: string | null;
        invoice_no: string | null;
        paid_amount: number | string;
        items: {
          id: string;
          medicine_id: string;
          batch_no: string;
          expiry_date: string;
          quantity: number;
          purchase_price: number | string;
          sale_price?: number | string | null;
          medicine_sale_price?: number | string | null;
        }[];
      };
      setSupplierId(pur.supplier_id || '');
      setInvoiceNo(pur.invoice_no || '');
      setPaid(String(pur.paid_amount));
      setRows(
        pur.items.map((it) => ({
          id: it.id,
          medicine_id: it.medicine_id,
          batch_no: it.batch_no,
          expiry_date: String(it.expiry_date).slice(0, 10),
          quantity: String(it.quantity),
          purchase_price: String(it.purchase_price),
          sale_price:
            it.sale_price !== null && it.sale_price !== undefined && it.sale_price !== ''
              ? String(it.sale_price)
              : String(it.medicine_sale_price ?? ''),
        }))
      );
      setEditingId(p.id);
      setEditNote(p.rejection_note || '');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Error');
    }
  };

  const doDelete = async (id: string) => {
    setListError('');
    setListMsg('');
    try {
      await api.del(`/purchases/${id}`);
      setListMsg(`✅ ${t(lang, 'purchaseDeleted')}`);
      setDelArm('');
      if (editingId === id) resetForm();
      await loadPurchases();
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Error');
      setDelArm('');
    }
  };

  useEffect(() => {
    loadPurchases().catch((err) => setListError(err instanceof Error ? err.message : 'Error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purQuery, purFrom, purTo]);

  const openDetail = async (id: string) => {
    setRetQtys({});
    setRetError('');
    setRetMsg('');
    try {
      const data = await api.get(`/purchases/${id}`);
      setDetail(data.purchase as PurchaseDetail);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Error');
    }
  };


  const setRow = (idx: number, key: keyof PurchaseItemDraft, value: string) =>
    setRows((rs) =>
      rs.map((r, i) => {
        if (i !== idx) return r;
        const next = { ...r, [key]: value };
        // Picking a medicine fills the sale price with its current one —
        // the buyer then adjusts it to the new rate (higher or lower).
        if (key === 'medicine_id') {
          const m = meds.find((x) => x.id === value);
          next.sale_price = m ? String(m.sale_price ?? '') : '';
        }
        return next;
      })
    );

  const addRow = () =>
    setRows((rs) => [
      ...rs,
      { medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' },
    ]);

  const removeRow = (idx: number) => setRows((rs) => rs.filter((_, i) => i !== idx));

  const total = rows.reduce(
    (sum, r) => sum + (Number(r.quantity) || 0) * (Number(r.purchase_price) || 0),
    0
  );
  // Due preview only once a paid amount has actually been typed.
  const duePreview = paid !== '' ? Math.max(0, total - (Number(paid) || 0)) : 0;
  const detailDue = detail
    ? Math.max(
        0,
        Number(detail.total_amount) - Number(detail.returned_total || 0) - Number(detail.paid_amount)
      )
    : 0;

  // Entry-time expiry warning: a row whose expiry is already past, or at most
  // 90 days away, is named here BEFORE saving. Warning only — never a block.
  // The day boundary is Kabul's, so the day-diff matches the server's dates.
  const todayStart = new Date(`${kabulToday()}T00:00:00`);
  const expiryWarnings = rows
    .filter((r) => r.medicine_id && r.expiry_date)
    .map((r) => ({
      name: meds.find((m) => m.id === r.medicine_id)?.name || '',
      date: r.expiry_date,
      days: Math.round(
        (new Date(`${r.expiry_date}T00:00:00`).getTime() - todayStart.getTime()) / 86400000
      ),
    }))
    .filter((w) => w.days <= 90);

  // Tint the expiry cell itself at the field: amber ≤90 days, red when past.
  const expiryCellClass = (dateStr: string) => {
    if (!dateStr) return '';
    const days = Math.round(
      (new Date(`${dateStr}T00:00:00`).getTime() - todayStart.getTime()) / 86400000
    );
    if (days < 0) return 'cell-past';
    if (days <= 90) return 'cell-warn';
    return '';
  };

  const addSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupMsg('');
    setSupError('');
    if (!supName.trim()) return;
    if (!validPhone(supPhone)) {
      setSupError(t(lang, 'phoneInvalid'));
      return;
    }
    try {
      await api.post('/suppliers', { name: supName.trim(), phone: supPhone.trim() || undefined });
      setSupMsg(t(lang, 'supplierAdded'));
      setSupName('');
      setSupPhone('');
      setSupFormOpen(false);
      await loadSuppliers();
    } catch (err) {
      setSupError(err instanceof Error ? err.message : 'Error');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    setBusy(true);
    try {
      // Never sell below the rate: the sale price must be at least the
      // purchase price of the batch being bought. The effective price is
      // the one typed here, or the medicine's current sale price when the
      // box is left as-is.
      for (const r of rows.filter((x) => x.medicine_id)) {
        const pp = Number(r.purchase_price) || 0;
        const sp =
          r.sale_price !== ''
            ? Number(r.sale_price)
            : Number(meds.find((m) => m.id === r.medicine_id)?.sale_price) || 0;
        if (sp < pp) {
          const name = meds.find((m) => m.id === r.medicine_id)?.name || '';
          setError(`${t(lang, 'saleBelowCost')}: ${name} — ${fmt(sp)} < ${fmt(pp)}`);
          setBusy(false);
          return;
        }
      }
      const payload = {
        supplier_id: supplierId || undefined,
        invoice_no: invoiceNo.trim() || undefined,
        paid_amount: paid === '' ? undefined : Number(paid),
        items: rows
          .filter((r) => r.medicine_id)
          .map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            medicine_id: r.medicine_id,
            batch_no: r.batch_no.trim(),
            expiry_date: r.expiry_date,
            quantity: Number(r.quantity),
            purchase_price: r.purchase_price === '' ? 0 : Number(r.purchase_price),
            sale_price: r.sale_price === '' ? null : Number(r.sale_price),
          })),
      };
      if (editingId) {
        const data = await api.put(`/purchases/${editingId}`, payload);
        // A corrected rejected purchase goes back to the boss.
        if (data.purchase.approval_status === 'pending') {
          setMsg(t(lang, 'resubmittedMsg'));
        } else {
          setMsg(
            `✅ ${t(lang, 'purchaseUpdated')}: ${data.purchase.invoice_no || ''} — ${fmt(Number(data.purchase.total_amount))} ${t(lang, 'currency')}`
          );
        }
        resetForm();
      } else {
        const data = await api.post('/purchases', payload);
        // In a child branch a purchase waits for the Main Branch.
        if (data.purchase.approval_status === 'pending') {
          setMsg(t(lang, 'sentForApproval'));
        } else {
          setMsg(
            `✅ ${t(lang, 'purchaseDone')}: ${data.purchase.invoice_no || ''} — ${fmt(Number(data.purchase.total_amount))} ${t(lang, 'currency')}`
          );
        }
        setRows([{ medicine_id: '', batch_no: '', expiry_date: '', quantity: '1', purchase_price: '', sale_price: '' }]);
        setInvoiceNo('');
        setPaid('');
        setSupplierId('');
      }
      await loadPurchases();
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Error';
      setError(m);
    }
    setBusy(false);
  };

  return (
    <>
      <div className="dash-head">
        <h2>{t(lang, 'purchases')}</h2>
        {!supFormOpen && (
          <button
            className="btn-primary"
            style={{ width: 'auto', marginTop: 0 }}
            onClick={() => {
              setSupError('');
              setSupMsg('');
              setSupFormOpen(true);
            }}
          >
            🏭 {t(lang, 'addSupplier')}
          </button>
        )}
      </div>
      {supMsg && <div className="success-box">{supMsg}</div>}

      {supFormOpen && (
      <div className="panel">
        <h3>🏭 {t(lang, 'addSupplier')}</h3>
        <form onSubmit={addSupplier}>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'name')} *</label>
              <input value={supName} onChange={(e) => setSupName(e.target.value)} />
            </div>
            <div className="field">
              <label>{t(lang, 'phone')}</label>
              <input value={supPhone} onChange={(e) => setSupPhone(e.target.value)} maxLength={10} inputMode="numeric" />
            </div>
          </div>
          {supError && <div className="error-box">{supError}</div>}
          <button className="btn-secondary" type="submit">
            {t(lang, 'save')}
          </button>{' '}
          <button className="btn-secondary" type="button" onClick={() => setSupFormOpen(false)}>
            {t(lang, 'cancel')}
          </button>
        </form>
      </div>
      )}

      <div className="panel">
        <h3>📦 {editingId ? t(lang, 'editPurchase') : t(lang, 'newPurchase')}</h3>
        {editNote && (
          <p className="note-text" style={{ fontSize: 14 }}>
            {t(lang, 'reviewNote')}: {editNote}
          </p>
        )}
        <form onSubmit={submit}>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'supplier')}</label>
              <select
                className="field-select"
                value={supplierId}
                onChange={(e) => {
                  setSupplierId(e.target.value);
                }}
              >
                <option value="">—</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{t(lang, 'invoiceNo')}</label>
              <input
                value={invoiceNo}
                onChange={(e) => {
                  setInvoiceNo(e.target.value);
                }}
              />
            </div>
            <div className="field">
              <label>{t(lang, 'paidAmount')}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
              />
            </div>
          </div>

          <table style={{ marginTop: 16 }}>
            <thead>
              <tr>
                <th>{t(lang, 'name')}</th>
                <th>{t(lang, 'genericName')}</th>
                <th>{t(lang, 'batch')}</th>
                <th>{t(lang, 'expiryDate')}</th>
                <th>{t(lang, 'qty')}</th>
                <th>{t(lang, 'purchasePrice')}</th>
                <th>{t(lang, 'salePrice')}</th>
                <th>{t(lang, 'lineTotal')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={idx}>
                  <td style={{ minWidth: 170 }}>
                    <select
                      className="cell-select"
                      value={r.medicine_id}
                      onChange={(e) => setRow(idx, 'medicine_id', e.target.value)}
                    >
                      <option value="">{t(lang, 'selectMedicine')}</option>
                      {meds
                        .filter(
                          (m) =>
                            (m.approval_status !== 'pending' && m.approval_status !== 'rejected') ||
                            rows.some((r) => r.medicine_id === m.id)
                        )
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                    </select>
                  </td>
                  <td>{meds.find((m) => m.id === r.medicine_id)?.generic_name || '—'}</td>
                  <td>
                    <input
                      className="cell-input"
                      value={r.batch_no}
                      onChange={(e) => setRow(idx, 'batch_no', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      className={`cell-input ${expiryCellClass(r.expiry_date)}`}
                      type="date"
                      value={r.expiry_date}
                      onChange={(e) => setRow(idx, 'expiry_date', e.target.value)}
                    />
                  </td>
                  <td style={{ width: 90 }}>
                    <input
                      className="cell-input"
                      type="number"
                      min="1"
                      step="1"
                      value={r.quantity}
                      onChange={(e) => setRow(idx, 'quantity', e.target.value)}
                    />
                  </td>
                  <td style={{ width: 110 }}>
                    <input
                      className="cell-input"
                      type="number"
                      min="0"
                      step="0.01"
                      value={r.purchase_price}
                      onChange={(e) => setRow(idx, 'purchase_price', e.target.value)}
                    />
                  </td>
                  <td style={{ width: 110 }}>
                    <input
                      className="cell-input"
                      type="number"
                      min="0"
                      step="0.01"
                      value={r.sale_price}
                      onChange={(e) => setRow(idx, 'sale_price', e.target.value)}
                      style={
                        r.sale_price !== '' &&
                        Number(r.sale_price) < Number(r.purchase_price || 0)
                          ? { borderColor: '#dc2626', backgroundColor: '#fef2f2' }
                          : undefined
                      }
                    />
                  </td>
                  <td className="line-total-cell">
                    {fmt((Number(r.quantity) || 0) * (Number(r.purchase_price) || 0))}
                  </td>
                  <td>
                    <button type="button" className="btn-remove" onClick={() => removeRow(idx)}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" className="btn-secondary" onClick={addRow}>
            ➕ {t(lang, 'addItem')}
          </button>

          <div className="total-row grand">
            <span>{t(lang, 'lineTotal')}</span>
            <span className="grand-amount">
              {fmt(total)} {t(lang, 'currency')}
            </span>
          </div>
          {duePreview > 0 && (
            <div className="total-row credit-preview">
              <span>{t(lang, 'dueAmount')}</span>
              <span>
                {fmt(duePreview)} {t(lang, 'currency')}
              </span>
            </div>
          )}

          {expiryWarnings.length > 0 && (
            <div className="error-box">
              {expiryWarnings.map((w, i) => (
                <div key={i}>
                  ⚠️ {w.name} — {t(lang, 'expiryDate')}: {w.date} —{' '}
                  {w.days < 0
                    ? t(lang, 'expiryPastWarn')
                    : `${t(lang, 'expirySoonWarn')} — ${w.days} ${t(lang, 'daysWord')}`}
                </div>
              ))}
            </div>
          )}
          {error && <div className="error-box">{error}</div>}
          {msg && <div className="success-box">{msg}</div>}
          <button className="btn-save" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy
              ? t(lang, 'loading')
              : editingId
                ? t(lang, 'saveChanges')
                : t(lang, 'completePurchase')}
          </button>
          {editingId && (
            <button
              className="btn-secondary"
              type="button"
              style={{ width: '100%', marginTop: 8 }}
              onClick={() => {
                resetForm();
                setError('');
                setMsg('');
              }}
            >
              {t(lang, 'cancel')}
            </button>
          )}
        </form>
      </div>

      <div className="panel">
        <h3>
          📦 {t(lang, 'recentPurchases')} <span className="count-badge neutral">{purchases.length}</span>
        </h3>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <input
            className="field-select"
            style={{ flex: '1 1 220px' }}
            placeholder={t(lang, 'searchPurchase')}
            value={purQuery}
            onChange={(e) => setPurQuery(e.target.value)}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted">{t(lang, 'fromDate')}</span>
            <input
              className="field-select"
              type="date"
              value={purFrom}
              onChange={(e) => setPurFrom(e.target.value)}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="muted">{t(lang, 'toDate')}</span>
            <input
              className="field-select"
              type="date"
              value={purTo}
              onChange={(e) => setPurTo(e.target.value)}
            />
          </label>
        </div>
        {(purQuery.trim() || purFrom || purTo) && purchases.length > 0 && (
          <p className="muted">
            {t(lang, 'billsCount')}: {fmt(purchases.length)} · {t(lang, 'netTotal')}:{' '}
            {fmt(
              purchases.reduce(
                (sum, p) => sum + Number(p.total_amount) - Number(p.returned_total || 0),
                0
              )
            )}{' '}
            {t(lang, 'currency')} · {t(lang, 'paidAmount')}:{' '}
            {fmt(purchases.reduce((sum, p) => sum + Number(p.paid_amount), 0))}{' '}
            {t(lang, 'currency')} · {t(lang, 'due')}:{' '}
            {fmt(
              purchases.reduce(
                (sum, p) =>
                  sum +
                  Math.max(
                    0,
                    Number(p.total_amount) -
                      Number(p.returned_total || 0) -
                      Number(p.paid_amount)
                  ),
                0
              )
            )}{' '}
            {t(lang, 'currency')}
          </p>
        )}
        {listError && <div className="error-box">{listError}</div>}
        {listMsg && <div className="success-box">{listMsg}</div>}
        {purchases.length === 0 ? (
          <p className="muted">—</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'invoiceNo')}</th>
                  <th>{t(lang, 'supplier')}</th>
                  <th>{t(lang, 'dateLabel')}</th>
                  <th>{t(lang, 'lineTotal')}</th>
                  <th>{t(lang, 'paidAmount')}</th>
                  <th>{t(lang, 'due')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((p) => {
                  const returned = Number(p.returned_total || 0);
                  const net = Number(p.total_amount) - returned;
                  const due = Math.max(0, net - Number(p.paid_amount));
                  return (
                    <tr key={p.id} onClick={() => openDetail(p.id)} style={{ cursor: 'pointer' }}>
                      <td>
                        {p.invoice_no || '—'}{' '}
                        {returned > 0 &&
                          (net <= 0 ? (
                            <span className="badge returned">↩️ {t(lang, 'returnedFull')}</span>
                          ) : (
                            <span className="badge warning">↩️ {t(lang, 'returnedPartial')}</span>
                          ))}
                        {p.approval_status === 'pending' && (
                          <span className="badge warning">{t(lang, 'pendingApproval')}</span>
                        )}
                        {p.approval_status === 'rejected' && (
                          <span className="badge expired">{t(lang, 'rejectedLabel')}</span>
                        )}
                        {p.approval_status === 'rejected' && p.rejection_note && (
                          <div className="note-text">{p.rejection_note}</div>
                        )}
                      </td>
                      <td>{p.supplier_name || '—'}</td>
                      <td>{String(p.purchase_date).slice(0, 10)}</td>
                      <td>{fmt(net)}</td>
                      <td>{fmt(Number(p.paid_amount))}</td>
                      <td className={due > 0 ? 'qty-low' : 'muted'}>{due > 0 ? fmt(due) : '—'}</td>
                      <td style={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                        <button className="btn small action-account-btn" onClick={() => openDetail(p.id)}>
                          {t(lang, 'purchaseDetails')}
                        </button>{' '}
                        <button className="btn small action-edit-btn" onClick={() => startEdit(p)}>
                          {'✏️'}
                        </button>{' '}
                        {delArm === p.id ? (
                          <button className="btn small btn-danger action-delete-btn armed" onClick={() => doDelete(p.id)}>
                            {t(lang, 'confirmDelete')}
                          </button>
                        ) : (
                          <button
                            className="btn small btn-danger action-delete-btn"
                            onClick={() => {
                              setListError('');
                              setListMsg('');
                              setDelArm(p.id);
                            }}
                          >
                            {'🗑️'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detail && (
        <div className="modal-overlay" onClick={() => setDetail(null)}><div className="modal-box" onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>
              {t(lang, 'purchaseDetails')}: {detail.invoice_no || '—'} · {detail.supplier_name || '—'}{' '}
              {detail.approval_status === 'pending' && (
                <span className="badge warning">{t(lang, 'pendingApproval')}</span>
              )}
              {detail.approval_status === 'rejected' && (
                <span className="badge expired">{t(lang, 'rejectedLabel')}</span>
              )}
            </h3>
            {detail.approval_status === 'rejected' && detail.rejection_note && (
              <p className="note-text" style={{ marginTop: 6 }}>
                {t(lang, 'reviewNote')}: {detail.rejection_note}
              </p>
            )}
            <button className="btn small" onClick={() => setDetail(null)}>
              ✕
            </button>
          </div>
          <div className="detail-stats">
            <div className="detail-stat">
              <span className="detail-stat-label">{t(lang, 'lineTotal')}</span>
              <span className="detail-stat-value">
                {fmt(Number(detail.total_amount) - Number(detail.returned_total || 0))}{' '}
                {t(lang, 'currency')}
              </span>
            </div>
            <div className="detail-stat">
              <span className="detail-stat-label">{t(lang, 'paidAmount')}</span>
              <span className="detail-stat-value">
                {fmt(Number(detail.paid_amount))} {t(lang, 'currency')}
              </span>
            </div>
            <div className="detail-stat">
              <span className="detail-stat-label">{t(lang, 'due')}</span>
              <span className={`detail-stat-value ${detailDue > 0 ? 'qty-low' : ''}`}>
                {fmt(detailDue)} {t(lang, 'currency')}
              </span>
            </div>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>{t(lang, 'name')}</th>
                <th>{t(lang, 'batch')}</th>
                <th>{t(lang, 'expiryDate')}</th>
                <th>{t(lang, 'quantity')}</th>
                <th>{t(lang, 'returnedQty')}</th>
                <th>{t(lang, 'remaining')}</th>
                <th>{t(lang, 'purchasePrice')}</th>
                <th>{t(lang, 'lineTotal')}</th>
              </tr>
            </thead>
            <tbody>
              {detail.items.map((it) => {
                const maxRet = Number(it.quantity) - Number(it.returned_quantity);
                return (
                  <tr key={it.id}>
                    <td>{it.medicine_name}</td>
                    <td>{it.batch_no}</td>
                    <td>{String(it.expiry_date).slice(0, 10)}</td>
                    <td>{it.quantity}</td>
                    <td>{Number(it.returned_quantity) || '—'}</td>
                    <td>{maxRet}</td>
                    <td>{fmt(Number(it.purchase_price))}</td>
                    <td>{fmt(Number(it.quantity) * Number(it.purchase_price))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {retError && <div className="error-box">{retError}</div>}
          {retMsg && <div className="success-box">{retMsg}</div>}
        </div></div>
      )}
    </>
  );
}

// The server runs on Asia/Kabul time, so "today" here is the Kabul date
// too — a browser in another timezone (e.g. America/Los_Angeles) would
// otherwise show the wrong day.
function kabulToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kabul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

// Kabul date + 24h time, e.g. "2026-11-23 14:05".
function kabulNowStr(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kabul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((pt) => pt.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

function todayStr(): string {
  return kabulToday();
}

// Simple CSS bar chart for the reports: revenue (grey) and profit
// (green, red when negative) per day or month. No chart library — the
// bars are divs, so it works offline and adds no weight. Exact figures
// stay in the table below it; hovering a column shows both values.
function LineChart({ points, color }: { points: { label: string; value: number }[]; color: string }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const W = 560, H = 220, pad = 34;
  const xy = points.map((p, i) => [pad + (i * (W - pad * 2)) / Math.max(1, points.length - 1), H - 28 - (Math.max(0, p.value) / max) * (H - 56)] as const);
  const line = xy.map((c) => c.join(',')).join(' ');
  const area = `${pad},${H - 28} ${line} ${W - pad},${H - 28}`;
  return (
    <svg className="svg-chart" viewBox={`0 0 ${W} ${H}`} role="img">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={pad} x2={W - pad} y1={H - 28 - f * (H - 56)} y2={H - 28 - f * (H - 56)} stroke="#e9e5f5" strokeDasharray="4 4" />
          <text x={pad - 4} y={H - 24 - f * (H - 56)} textAnchor="end" fontSize="10" fill="#94a3b8">{fmt(Math.round(max * f))}</text>
        </g>
      ))}
      <polygon points={area} fill={color} opacity="0.12" />
      <polyline points={line} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {xy.map((c, i) => (
        <g key={points[i].label}>
          <circle cx={c[0]} cy={c[1]} r="4" fill={color}><title>{`${points[i].label}: ${fmt(points[i].value)}`}</title></circle>
          <text x={c[0]} y={H - 8} textAnchor="middle" fontSize="10" fill="#94a3b8">{points[i].label}</text>
        </g>
      ))}
    </svg>
  );
}

function ColumnChart({ points, color }: { points: { label: string; value: number }[]; color: string }) {
  const max = Math.max(1, ...points.map((p) => Math.abs(p.value)));
  const W = 560, H = 220, pad = 34;
  const slot = (W - pad * 2) / points.length;
  return (
    <svg className="svg-chart" viewBox={`0 0 ${W} ${H}`} role="img">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={pad} x2={W - pad} y1={H - 28 - f * (H - 56)} y2={H - 28 - f * (H - 56)} stroke="#e9e5f5" strokeDasharray="4 4" />
          <text x={pad - 4} y={H - 24 - f * (H - 56)} textAnchor="end" fontSize="10" fill="#94a3b8">{fmt(Math.round(max * f))}</text>
        </g>
      ))}
      {points.map((p, i) => {
        const hgt = Math.max(2, (Math.abs(p.value) / max) * (H - 56));
        const x = pad + i * slot + slot * 0.28;
        return (
          <g key={p.label}>
            <rect x={x} y={H - 28 - hgt} width={slot * 0.44} height={hgt} rx="5" fill={p.value < 0 ? '#ef4444' : color}>
              <title>{`${p.label}: ${fmt(p.value)}`}</title>
            </rect>
            <text x={pad + i * slot + slot / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#94a3b8">{p.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function BarChart({
  points,
  revLabel,
  profitLabel,
}: {
  points: { label: string; revenue: number; profit: number }[];
  revLabel: string;
  profitLabel: string;
}) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.revenue, Math.abs(p.profit))));
  const showLabels = points.length <= 31;
  const showValues = points.length <= 20;
  return (
    <div className="chart-wrap">
      <div className="chart-legend">
        <span>
          <i className="dot dot-rev" /> {revLabel}
        </span>
        <span>
          <i className="dot dot-profit" /> {profitLabel}
        </span>
      </div>
      <div className="chart">
        {points.map((p) => (
          <div
            className="chart-col"
            key={p.label}
            title={`${p.label} · ${revLabel}: ${fmt(p.revenue)} · ${profitLabel}: ${fmt(p.profit)}`}
          >
            <div className="chart-bars">
              <div
                className="bar-col"
                style={{ height: `${Math.max(4, (p.revenue / max) * 100)}%` }}
              >
                {showValues && p.revenue !== 0 && (
                  <span className="bar-val">{fmt(p.revenue)}</span>
                )}
                <div className="bar bar-rev" />
              </div>
              <div
                className="bar-col"
                style={{ height: `${Math.max(4, (Math.abs(p.profit) / max) * 100)}%` }}
              >
                {showValues && p.profit !== 0 && (
                  <span className="bar-val">{fmt(p.profit)}</span>
                )}
                <div className={`bar ${p.profit < 0 ? 'bar-neg' : 'bar-profit'}`} />
              </div>
            </div>
            {showLabels && <div className="chart-label">{p.label}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

// The most recent Saturday (start of the Afghan work week) as YYYY-MM-DD.
function weekStartStr(): string {
  const d = new Date(`${kabulToday()}T00:00:00`);
  const diff = (d.getDay() + 1) % 7; // Sat→0, Sun→1, Mon→2, … Fri→6
  d.setDate(d.getDate() - diff);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type ReportTab = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'range' | 'stock';

interface DayCloseMismatch {
  medicine_name: string;
  batch_no: string;
  on_hand: number;
  ledger_qty: number;
}

interface DayCloseInfo {
  closed: boolean;
  close: {
    closed_at: string;
    expected_cash: number;
    counted_cash: number;
    difference: number;
    note: string | null;
    closed_by_name: string | null;
  } | null;
  cash: {
    till: number;
    customerPayments: number;
    refunds: number;
    supplierPaid: number;
    expected: number;
  };
  stock: {
    sales: { sold: number; returned: number; ledgerNet: number; ok: boolean };
    ledger: { ok: boolean; mismatches: DayCloseMismatch[] };
    movements: {
      purchased: number;
      sold: number;
      saleReturned: number;
      purchaseReturned: number;
      writtenOff: number;
    };
  };
}

// Day Close — the end-of-day panel on the Daily report tab: the cash
// reconciliation (what the drawer should hold), the stock check (ledger
// vs documents), and the lock itself. Closing is two-step; reopening is
// admin only (the server enforces it too).
function DayClosePanel({ lang, date, role }: { lang: Lang; date: string; role: string }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<DayCloseInfo | null>(null);
  const [loadError, setLoadError] = useState('');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [closeArm, setCloseArm] = useState(false);
  const [reopenArm, setReopenArm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setInfo(null);
    setLoadError('');
    setCounted('');
    setNote('');
    setCloseArm(false);
    setReopenArm(false);
    setMessage('');
    setError('');
    api
      .get(`/reports/day-close?date=${date}`)
      .then((data) => {
        if (alive) setInfo(data as DayCloseInfo);
      })
      .catch((err) => {
        if (alive) setLoadError(err instanceof Error ? err.message : 'Error');
      });
    return () => {
      alive = false;
    };
  }, [date]);

  const reload = async () => {
    const data = await api.get(`/reports/day-close?date=${date}`);
    setInfo(data as DayCloseInfo);
  };

  const doClose = async () => {
    if (!closeArm) {
      setCloseArm(true);
      return;
    }
    const countedNum = Number(counted);
    if (counted.trim() === '' || !Number.isFinite(countedNum) || countedNum < 0) {
      setError(t(lang, 'dayCloseCountedRequired'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.post('/reports/day-close', {
        date,
        counted_cash: countedNum,
        note: note.trim() || undefined,
      });
      setMessage(t(lang, 'dayCloseDone'));
      setCloseArm(false);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
      setCloseArm(false);
    }
    setBusy(false);
  };

  const doReopen = async () => {
    if (!reopenArm) {
      setReopenArm(true);
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api.post('/reports/day-close/reopen', { date });
      setMessage(t(lang, 'dayCloseReopened'));
      setReopenArm(false);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
      setReopenArm(false);
    }
    setBusy(false);
  };

  const countedNum = counted.trim() === '' ? null : Number(counted);
  const diff =
    info && countedNum !== null && Number.isFinite(countedNum)
      ? Math.round((countedNum - info.cash.expected) * 100) / 100
      : null;

  return (
    <div className="panel">
      <div className="panel-head">
        <button type="button" className="link-btn" onClick={() => setOpen(!open)}><h3 style={{ marginTop: 0 }}>🔒 {t(lang, 'dayClose')} — {date} {open ? '⌄' : '›'}</h3></button>
        {info &&
          (info.closed ? (
            <span className="badge warning">🔒 {t(lang, 'dayCloseClosed')}</span>
          ) : (
            <span className="badge ok">{t(lang, 'dayCloseOpen')}</span>
          ))}
      </div>
      {open && (<>
      <p className="muted">{t(lang, 'dayCloseDesc')}</p>
      {loadError && <div className="error-box">{loadError}</div>}
      {message && <div className="success-box">{message}</div>}
      {error && <div className="error-box">{error}</div>}
      {!info && !loadError && <p className="muted">{t(lang, 'loading')}</p>}
      {info && (
        <>
          <table>
            <tbody>
              <tr>
                <td>{t(lang, 'dayCloseTill')}</td>
                <td style={{ textAlign: 'end' }}>{fmt(info.cash.till)}</td>
              </tr>
              <tr>
                <td>+ {t(lang, 'dayClosePayments')}</td>
                <td style={{ textAlign: 'end' }}>{fmt(info.cash.customerPayments)}</td>
              </tr>
              <tr>
                <td>− {t(lang, 'dayCloseRefunds')}</td>
                <td style={{ textAlign: 'end' }}>{fmt(info.cash.refunds)}</td>
              </tr>
              <tr>
                <td>− {t(lang, 'dayCloseSupplierPaid')}</td>
                <td style={{ textAlign: 'end' }}>{fmt(info.cash.supplierPaid)}</td>
              </tr>
              <tr>
                <td>
                  <strong>{t(lang, 'dayCloseExpected')}</strong>
                </td>
                <td style={{ textAlign: 'end' }}>
                  <strong>{fmt(info.cash.expected)}</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <h4 style={{ marginBottom: 6 }}>📦 {t(lang, 'dayCloseStockTitle')}</h4>
          <p style={{ margin: '4px 0' }}>
            {info.stock.sales.ok ? '✅' : '⚠️'}{' '}
            {t(lang, info.stock.sales.ok ? 'dayCloseSalesOk' : 'dayCloseSalesBad')}{' '}
            <span className="muted">
              ({t(lang, 'dayCloseSoldUnits')} {fmt(info.stock.sales.sold)} −{' '}
              {t(lang, 'dayCloseReturnedUnits')} {fmt(info.stock.sales.returned)} ={' '}
              {fmt(info.stock.sales.ledgerNet)})
            </span>
          </p>
          <p style={{ margin: '4px 0' }}>
            {info.stock.ledger.ok ? '✅' : '⚠️'}{' '}
            {t(lang, info.stock.ledger.ok ? 'dayCloseLedgerOk' : 'dayCloseLedgerBad')}
            {!info.stock.ledger.ok && (
              <span className="muted">
                {' '}
                ({info.stock.ledger.mismatches.length} {t(lang, 'dayCloseBatchesDiffer')})
              </span>
            )}
          </p>
          {!info.stock.ledger.ok && info.stock.ledger.mismatches.length > 0 && (
            <ul className="muted" style={{ margin: '4px 0' }}>
              {info.stock.ledger.mismatches.map((m) => (
                <li key={`${m.medicine_name}-${m.batch_no}`}>
                  {m.medicine_name} ({m.batch_no}): {fmt(m.on_hand)} ≠ {fmt(m.ledger_qty)}
                </li>
              ))}
            </ul>
          )}
          <p className="muted" style={{ margin: '4px 0' }}>
            {t(lang, 'dayClosePurchased')}: {fmt(info.stock.movements.purchased)} ·{' '}
            {t(lang, 'dayCloseSoldUnits')}: {fmt(info.stock.movements.sold)} ·{' '}
            {t(lang, 'dayCloseReturnedUnits')}: {fmt(info.stock.movements.saleReturned)} ·{' '}
            {t(lang, 'dayClosePurchaseReturned')}: {fmt(info.stock.movements.purchaseReturned)} ·{' '}
            {t(lang, 'dayCloseWrittenOff')}: {fmt(info.stock.movements.writtenOff)}
          </p>

          {info.closed && info.close ? (
            <>
              <table>
                <tbody>
                  <tr>
                    <td>{t(lang, 'dayCloseClosedBy')}</td>
                    <td style={{ textAlign: 'end' }}>
                      {info.close.closed_by_name || '—'} ·{' '}
                      {new Date(info.close.closed_at).toLocaleString(undefined, {
                        timeZone: 'Asia/Kabul',
                      })}
                    </td>
                  </tr>
                  <tr>
                    <td>{t(lang, 'dayCloseCounted')}</td>
                    <td style={{ textAlign: 'end' }}>{fmt(info.close.counted_cash)}</td>
                  </tr>
                  <tr>
                    <td>{t(lang, 'dayCloseDifference')}</td>
                    <td
                      style={{
                        textAlign: 'end',
                        color: info.close.difference !== 0 ? '#dc2626' : undefined,
                      }}
                    >
                      {fmt(info.close.difference)}
                    </td>
                  </tr>
                </tbody>
              </table>
              {info.close.note && <p>📝 {info.close.note}</p>}
              {role === 'admin' && (
                <button
                  className={reopenArm ? 'btn-danger armed' : 'btn-danger'}
                  onClick={doReopen}
                  disabled={busy}
                >
                  {reopenArm ? t(lang, 'dayCloseReopenConfirm') : `🔓 ${t(lang, 'dayCloseReopen')}`}
                </button>
              )}
            </>
          ) : (
            <div
              style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', marginTop: 12 }}
            >
              <div className="field">
                <label>{t(lang, 'dayCloseCounted')}</label>
                <input
                  className="cell-input"
                  type="number"
                  min="0"
                  step="any"
                  value={counted}
                  onChange={(e) => setCounted(e.target.value)}
                />
              </div>
              <div className="field">
                <label>{t(lang, 'dayCloseNote')}</label>
                <input
                  className="cell-input"
                  value={note}
                  placeholder={t(lang, 'dayCloseNotePh')}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              {diff !== null && (
                <div style={{ paddingBottom: 8 }}>
                  <span className="muted">{t(lang, 'dayCloseDifference')}: </span>
                  <strong style={{ color: diff !== 0 ? '#dc2626' : '#15803d' }}>{fmt(diff)}</strong>
                </div>
              )}
              <button className="btn-save" onClick={doClose} disabled={busy}>
                {closeArm ? t(lang, 'dayCloseConfirm') : `🔒 ${t(lang, 'dayCloseButton')}`}
              </button>
            </div>
          )}
        </>
      )}
      </>)}
    </div>
  );
}

// WhatsApp reports — one section for sending the day's summary to the
// owners and managing their numbers. Every user can send (the owner's
// decision); only the Main Branch admin manages the numbers. The figures
// come from the whatsapp-summary route, which serves any date for the
// caller's own branch to any role. The preview shows exactly the text
// that will open in WhatsApp, so the sender can check it first.
function WhatsAppPage({ lang, isMainAdmin }: { lang: Lang; isMainAdmin: boolean }) {
  const [date, setDate] = useState(todayStr());
  const [numbers, setNumbers] = useState<string[]>([]);
  const [newNumber, setNewNumber] = useState('');
  const [numMsg, setNumMsg] = useState('');
  const [numError, setNumError] = useState('');
  const [preview, setPreview] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const fetchMessage = async (d: string): Promise<string> => {
    const data = await api.get(`/reports/whatsapp-summary?date=${d}`);
    return buildWaSummaryMessage(
      lang,
      (data.branch_name as string) || '',
      d,
      data.summary as Summary,
      Number(data.purchases?.bills || 0),
      Number(data.purchases?.net || 0),
      data.cash,
      !!data.closed
    );
  };

  useEffect(() => {
    api
      .get('/settings/owner-whatsapp')
      .then((data) => setNumbers((data.numbers as string[]) || []))
      .catch((err) => setNumError(err instanceof Error ? err.message : 'Error'));
  }, []);

  useEffect(() => {
    let alive = true;
    setPreviewLoading(true);
    setPreviewError('');
    fetchMessage(date)
      .then((text) => {
        if (alive) setPreview(text);
      })
      .catch((err) => {
        if (alive) {
          setPreview('');
          setPreviewError(err instanceof Error ? err.message : 'Error');
        }
      })
      .finally(() => {
        if (alive) setPreviewLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, lang]);

  const cleanWaNumber = (raw: string) => {
    let n = raw
      .replace(/[\s\-()]/g, '')
      .replace(/^\+/, '');
    if (n.startsWith('00')) n = n.slice(2);
    // Same rule as the server: Afghan local format 0XXXXXXXXX becomes
    // 93XXXXXXXXX, which is what wa.me needs.
    if (/^0\d{9}$/.test(n)) n = `93${n.slice(1)}`;
    return n;
  };

  const addNumber = () => {
    setNumMsg('');
    setNumError('');
    const cleaned = cleanWaNumber(newNumber);
    if (cleaned === '') return;
    if (!/^\d{9,15}$/.test(cleaned)) {
      setNumError(t(lang, 'ownerWhatsappInvalid'));
      return;
    }
    if (numbers.includes(cleaned)) {
      setNumError(t(lang, 'ownerWhatsappDuplicate'));
      return;
    }
    setNumbers([...numbers, cleaned]);
    setNewNumber('');
  };

  const saveNumbers = async (e: React.FormEvent) => {
    e.preventDefault();
    setNumMsg('');
    setNumError('');
    try {
      const data = await api.post('/settings/owner-whatsapp', { numbers });
      setNumbers((data.numbers as string[]) || []);
      setNumMsg(t(lang, 'saved'));
    } catch (err) {
      setNumError(err instanceof Error ? err.message : 'Error');
    }
  };

  const sendTo = async (number: string) => {
    setSending(true);
    setSendError('');
    try {
      // Rebuilt fresh at send time so the figures are never stale.
      const text = await fetchMessage(date);
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, '_blank');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Error');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <h2>📲 {t(lang, 'whatsappTitle')}</h2>
      <p className="muted">{t(lang, 'whatsappDesc')}</p>

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>📤 {t(lang, 'whatsappSendTitle')}</h3>
        <div className="form-grid">
          <div className="field">
            <label>{t(lang, 'dateLabel')}</label>
            <input
              className="cell-input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>
        {numbers.length === 0 ? (
          <p className="note-text">{isMainAdmin ? t(lang, 'whatsappNoNumber') : t(lang, 'whatsappAskAdmin')}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {numbers.map((n) => (
              <div key={n} className="wa-row">
                <span className="wa-number">{n}</span>
                <button className="btn-primary wa-send" onClick={() => sendTo(n)} disabled={sending}>
                  {t(lang, 'whatsappSend')}
                </button>
              </div>
            ))}
          </div>
        )}
        {sendError && <div className="error-box">{sendError}</div>}
      </div>

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>👁️ {t(lang, 'whatsappPreview')}</h3>
        {previewLoading ? (
          <p className="muted">{t(lang, 'loading')}</p>
        ) : previewError ? (
          <div className="error-box">{previewError}</div>
        ) : (
          <pre className="wa-preview">{preview}</pre>
        )}
      </div>

      {isMainAdmin && (
        <div className="panel">
          <h3>📲 {t(lang, 'ownerWhatsapp')}</h3>
          <p className="muted" style={{ fontSize: 14, marginTop: -6 }}>
            {t(lang, 'ownerWhatsappDesc')}
          </p>
          {numbers.length === 0 ? (
            <p className="muted">{t(lang, 'ownerWhatsappNone')}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
              {numbers.map((n) => (
                <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontFamily: 'monospace' }}>{n}</span>
                  <button
                    type="button"
                    className="btn-remove"
                    onClick={() => setNumbers(numbers.filter((x) => x !== n))}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={saveNumbers}>
            <div className="form-grid">
              <div className="field">
                <label>{t(lang, 'ownerWhatsapp')}</label>
                <input
                  value={newNumber}
                  onChange={(e) => setNewNumber(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addNumber();
                    }
                  }}
                  placeholder="93700123456"
                  inputMode="tel"
                />
              </div>
            </div>
            <button type="button" className="btn-secondary" onClick={addNumber}>
              {t(lang, 'ownerWhatsappAdd')}
            </button>{' '}
            <button className="btn-save" type="submit">
              {t(lang, 'save')}
            </button>
            {numError && <div className="error-box">{numError}</div>}
            {numMsg && <div className="success-box">{numMsg}</div>}
          </form>
        </div>
      )}
    </>
  );
}

function ReportsPage({
  lang,
  role,
  isMainAdmin,
}: {
  lang: Lang;
  role: string;
  isMainAdmin: boolean;
}) {
  // Defaults come from the Kabul date, not the browser's local date:
  // near a month boundary a browser in another timezone would default
  // the month/range one month off.
  const now = new Date(`${kabulToday()}T00:00:00`);
  const [tab, setTab] = useState<ReportTab>('daily');
  const [date, setDate] = useState(todayStr());
  const [weekStart, setWeekStart] = useState(weekStartStr());
  const [rangeFrom, setRangeFrom] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  );
  const [rangeTo, setRangeTo] = useState(todayStr());
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [prevSummary, setPrevSummary] = useState<Summary | null>(null);
  const [prevLabel, setPrevLabel] = useState('');
  const [daySales, setDaySales] = useState<SaleRow[]>([]);
  const [days, setDays] = useState<DayRow[]>([]);
  const [months, setMonths] = useState<MonthRow[]>([]);
  const [medRows, setMedRows] = useState<MedRow[]>([]);
  const [stockData, setStockData] = useState<StockData | null>(null);
  const [purchRows, setPurchRows] = useState<PurchRow[]>([]);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [branch, setBranch] = useState<BranchInfo | null>(null);
  // The Main admin can read another branch's reports: the selected
  // branch id, or '' for the admin's own branch. Everyone else always
  // sees their own branch — the server ignores the parameter for them.
  const [viewBranchId, setViewBranchId] = useState('');
  const [branches, setBranches] = useState<BranchRow[]>([]);

  useEffect(() => {
    api
      .get('/settings/branch')
      .then((data) => setBranch(data.branch as BranchInfo))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  useEffect(() => {
    if (!isMainAdmin) return;
    api
      .get('/branches')
      .then((data) => setBranches(data.branches as BranchRow[]))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, [isMainAdmin]);

  // WhatsApp daily summary: one send button per owner number. The
  // message is built from fresh fetches (never from possibly stale page
  // state) and opened in WhatsApp addressed to that owner.
  const [waSending, setWaSending] = useState(false);
  const [waMessage, setWaMessage] = useState('');
  const [waNumbers, setWaNumbers] = useState<string[]>([]);

  useEffect(() => {
    api
      .get('/settings/owner-whatsapp')
      .then((data) => setWaNumbers((data.numbers as string[]) || []))
      .catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  // Append the viewed branch to a report URL (every report fetch and
  // export goes through this, so the whole page follows the selector).
  const q = (url: string) =>
    viewBranchId ? `${url}${url.includes('?') ? '&' : '?'}branch_id=${viewBranchId}` : url;

  const sendWhatsApp = async (number: string) => {
    setWaSending(true);
    setWaMessage('');
    try {
      const daily = await api.get(q(`/reports/daily?date=${date}`));
      const s = daily.summary as Summary;
      const purch = await api.get(q(`/reports/purchases?period=daily&date=${date}`));
      const rows = ((purch.suppliers as PurchRow[]) || []);
      const purchBills = rows.reduce((a, r) => a + Number(r.bills || 0), 0);
      const purchNet = rows.reduce((a, r) => a + Number(r.net || 0), 0);
      // Cash and the close state belong to the own branch only: the
      // day-close route never takes another branch's id, so another
      // branch's message carries sales + purchases only.
      let cash: {
        till: number;
        customerPayments: number;
        refunds: number;
        supplierPaid: number;
        expected: number;
      } | null = null;
      let closed = false;
      if (!viewingOther) {
        try {
          const dc = await api.get(`/reports/day-close?date=${date}`);
          cash = dc.cash;
          closed = !!dc.closed;
        } catch {
          cash = null;
        }
      }
      const text = buildWaSummaryMessage(
        lang,
        printBranch?.name || '',
        date,
        s,
        purchBills,
        purchNet,
        cash,
        closed
      );
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, '_blank');
    } catch (err) {
      setWaMessage(err instanceof Error ? err.message : 'Error');
    } finally {
      setWaSending(false);
    }
  };

  // Print the report sheet as soon as it has rendered (same pattern as
  // the receipt): the browser dialog offers both the printer and
  // "Save as PDF", and the browser renders Pashto text correctly.
  useEffect(() => {
    if (!printing) return;
    const timer = setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 80);
    return () => clearTimeout(timer);
  }, [printing]);

  const doExport = async () => {
    setError('');
    setExporting(true);
    try {
      if (tab === 'stock') {
        await api.download(q('/reports/export?period=stock'), 'pharmacy-stock-value.xlsx');
      } else if (tab === 'daily') {
        await api.download(q(`/reports/export?period=daily&date=${date}`), `pharmacy-report-daily-${date}.xlsx`);
      } else if (tab === 'weekly') {
        await api.download(
          q(`/reports/export?period=weekly&date=${weekStart}`),
          `pharmacy-report-weekly-${weekStart}.xlsx`
        );
      } else if (tab === 'range') {
        await api.download(
          q(`/reports/export?period=range&from=${rangeFrom}&to=${rangeTo}`),
          `pharmacy-report-range-${rangeFrom}-${rangeTo}.xlsx`
        );
      } else if (tab === 'monthly') {
        await api.download(
          q(`/reports/export?period=monthly&year=${year}&month=${month}`),
          `pharmacy-report-monthly-${year}-${month}.xlsx`
        );
      } else {
        await api.download(q(`/reports/export?period=yearly&year=${year}`), `pharmacy-report-yearly-${year}.xlsx`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setExporting(false);
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setError('');
        setSummary(null);
        setPrevSummary(null);
        setPrevLabel('');
        setDays([]);
        setDaySales([]);
        setMedRows([]);
        setPurchRows([]);
        setMonths([]);
        setStockData(null);
        if (tab === 'stock') {
          const data = await api.get(q('/reports/stock-value'));
          if (!alive) return;
          setStockData({
            totals: data.totals as StockTotals,
            medicines: data.medicines as StockMedRow[],
          });
          return;
        }
        if (tab === 'daily') {
          const data = await api.get(q(`/reports/daily?date=${date}`));
          if (!alive) return;
          setSummary(data.summary as Summary);
          setDaySales(data.sales as SaleRow[]);
        } else if (tab === 'weekly') {
          const data = await api.get(q(`/reports/weekly?date=${weekStart}`));
          if (!alive) return;
          setSummary(data.summary as Summary);
          setDays(data.days as DayRow[]);
        } else if (tab === 'monthly') {
          const data = await api.get(q(`/reports/monthly?year=${year}&month=${month}`));
          if (!alive) return;
          setSummary(data.summary as Summary);
          setPrevSummary(data.previous as Summary);
          setPrevLabel(String(data.previousLabel || ''));
          setDays(data.days as DayRow[]);
        } else if (tab === 'range') {
          const data = await api.get(q(`/reports/range?from=${rangeFrom}&to=${rangeTo}`));
          if (!alive) return;
          setSummary(data.summary as Summary);
          setDays(data.days as DayRow[]);
        } else {
          const data = await api.get(q(`/reports/yearly?year=${year}`));
          if (!alive) return;
          setSummary(data.summary as Summary);
          setMonths(data.months as MonthRow[]);
        }
        const medParams =
          tab === 'daily'
            ? `period=daily&date=${date}`
            : tab === 'weekly'
              ? `period=weekly&date=${weekStart}`
              : tab === 'monthly'
                ? `period=monthly&year=${year}&month=${month}`
                : tab === 'range'
                  ? `period=range&from=${rangeFrom}&to=${rangeTo}`
                  : `period=yearly&year=${year}`;
        const medData = await api.get(q(`/reports/medicines?${medParams}`));
        if (!alive) return;
        setMedRows(medData.medicines as MedRow[]);
        const purchData = await api.get(q(`/reports/purchases?${medParams}`));
        if (!alive) return;
        setPurchRows(purchData.suppliers as PurchRow[]);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [tab, date, weekStart, year, month, rangeFrom, rangeTo, viewBranchId]);

  const tabs: { key: ReportTab; label: string }[] = [
    { key: 'daily', label: t(lang, 'daily') },
    { key: 'weekly', label: t(lang, 'weekly') },
    { key: 'monthly', label: t(lang, 'monthly') },
    { key: 'yearly', label: t(lang, 'yearly') },
    { key: 'range', label: t(lang, 'range') },
    { key: 'stock', label: t(lang, 'stockValue') },
  ];

  // The week is 7 days: Saturday–Friday. Friday is included because
  // the pharmacy is sometimes open and sells on Friday.
  const weekEnd = (() => {
    const d = new Date(`${weekStart}T00:00:00`);
    if (Number.isNaN(d.getTime())) return weekStart;
    d.setDate(d.getDate() + 6);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  })();
  const periodTitle =
    tab === 'daily'
      ? `${t(lang, 'daily')} — ${date}`
      : tab === 'weekly'
        ? `${t(lang, 'weekly')} — ${weekStart} → ${weekEnd}`
        : tab === 'monthly'
          ? `${t(lang, 'monthly')} — ${year}-${String(month).padStart(2, '0')}`
          : tab === 'range'
            ? `${t(lang, 'range')} — ${rangeFrom} → ${rangeTo}`
            : `${t(lang, 'yearly')} — ${year}`;

  const negStyle = (v: number | string) =>
    Number(v) < 0 ? { color: '#dc2626' } : undefined;

  // The branch whose reports are on screen: the selected branch when
  // the Main admin picked another one, otherwise the own branch. The
  // print letterhead follows the same choice; Day Close stays hidden
  // for another branch — closing a day is that branch's own action.
  const viewedBranch = viewBranchId ? branches.find((b) => b.id === viewBranchId) || null : null;
  const viewingOther = !!viewedBranch && viewedBranch.id !== branch?.id;
  const printBranch = viewingOther ? viewedBranch : branch;

  // Month-over-month change: signed difference plus percent, green when
  // up, red when down. No percent when last month was zero.
  const changeCell = (cur: number, prev: number) => {
    const diff = Math.round((cur - prev) * 100) / 100;
    const pct = prev !== 0 ? Math.round((diff / prev) * 1000) / 10 : null;
    const color = diff > 0 ? '#15803d' : diff < 0 ? '#dc2626' : undefined;
    const sign = diff > 0 ? '+' : '';
    return (
      <span style={{ color }}>
        {sign}
        {fmt(diff)}
        {pct !== null ? ` (${sign}${pct}%)` : ''}
      </span>
    );
  };

  return (
    <>
      <div className="dash-head">
        <h2>{t(lang, 'reports')}</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={doExport} disabled={exporting}>
            📊 {exporting ? t(lang, 'loading') : t(lang, 'exportExcel')}
          </button>
          <button
            className="btn"
            onClick={() => setPrinting(true)}
            disabled={tab === 'stock' ? !stockData : !summary}
          >
            🖨️ {t(lang, 'printPdf')}
          </button>
        </div>
      </div>
      <div className="tabs">
        {tabs.map((tb) => (
          <button
            key={tb.key}
            className={tab === tb.key ? 'active' : ''}
            onClick={() => setTab(tb.key)}
          >
            {tb.label}
          </button>
        ))}
      </div>

      <div className="report-controls">
        {isMainAdmin && branches.length > 1 && (
          <div className="field">
            <label>{t(lang, 'branchCol')}</label>
            <select
              className="field-select"
              value={viewBranchId || (branch ? branch.id : '')}
              onChange={(e) => setViewBranchId(e.target.value)}
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {tab === 'daily' && (
          <div className="field">
            <label>{t(lang, 'dateLabel')}</label>
            <input
              className="cell-input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        )}
        {tab === 'weekly' && (
          <div className="field">
            <label>{t(lang, 'fromDate')}</label>
            <input
              className="cell-input"
              type="date"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value)}
            />
          </div>
        )}
        {tab === 'range' && (
          <>
            <div className="field">
              <label>{t(lang, 'fromDate')}</label>
              <input
                className="cell-input"
                type="date"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
              />
            </div>
            <div className="field">
              <label>{t(lang, 'toDate')}</label>
              <input
                className="cell-input"
                type="date"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
              />
            </div>
          </>
        )}
        {tab === 'monthly' && (
          <>
            <div className="field">
              <label>{t(lang, 'year')}</label>
              <input
                className="cell-input"
                type="number"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label>{t(lang, 'month')}</label>
              <select
                className="field-select"
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        {tab === 'yearly' && (
          <div className="field">
            <label>{t(lang, 'year')}</label>
            <input
              className="cell-input"
              type="number"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </div>
        )}
      </div>

      {error && <div className="error-box">{error}</div>}
      {!summary && !error && <p className="muted">{t(lang, 'loading')}</p>}
      {tab !== 'stock' && summary && (
        <div className="cards dash-cards">
          <div className="card dash-card accent-green">
            <div className="card-top">
              <span className="card-icon">💰</span>
              <span className="card-label">{t(lang, 'revenue')}</span>
            </div>
            <div className="card-value">{fmt(summary.revenue)}</div>
            <div className="card-sub">{t(lang, 'currency')}</div>
          </div>
          <div className="card dash-card accent-teal">
            <div className="card-top">
              <span className="card-icon">📈</span>
              <span className="card-label">{t(lang, 'profit')}</span>
            </div>
            <div className="card-value" style={negStyle(summary.profit)}>
              {fmt(summary.profit)}
            </div>
            <div className="card-sub">
              {t(lang, 'cost')}: {fmt(summary.cost_total)} · {t(lang, 'profitMargin')}:{' '}
              {summary.revenue !== 0
                ? Math.round((summary.profit / summary.revenue) * 1000) / 10
                : 0}
              %
            </div>
          </div>
          <div className="card dash-card accent-blue">
            <div className="card-top">
              <span className="card-icon">🧾</span>
              <span className="card-label">{t(lang, 'salesCount')}</span>
            </div>
            <div className="card-value">{fmt(summary.sales_count)}</div>
            <div className="card-sub">
              {t(lang, 'itemsSold')}: {fmt(summary.items_sold)}
            </div>
          </div>
          {Number(summary.returns_total || 0) > 0 && (
            <div className="card dash-card accent-amber">
              <div className="card-top">
                <span className="card-icon">↩️</span>
                <span className="card-label">{t(lang, 'returnsLabel')}</span>
              </div>
              <div className="card-value">{fmt(summary.returns_total || 0)}</div>
              <div className="card-sub">{t(lang, 'currency')}</div>
            </div>
          )}
        </div>
      )}

      {tab === 'stock' && stockData && (
        <>
          <div className="cards dash-cards">
            <div className="card dash-card accent-blue">
              <div className="card-top">
                <span className="card-icon">🏷️</span>
                <span className="card-label">{t(lang, 'totalStockValue')}</span>
              </div>
              <div className="card-value">{fmt(stockData.totals.cost_total)}</div>
              <div className="card-sub">{t(lang, 'currency')}</div>
            </div>
            <div className="card dash-card accent-green">
              <div className="card-top">
                <span className="card-icon">💰</span>
                <span className="card-label">{t(lang, 'saleValue')}</span>
              </div>
              <div className="card-value">{fmt(stockData.totals.sale_value)}</div>
              <div className="card-sub">
                {t(lang, 'expectedProfit')}: {fmt(stockData.totals.expected_profit)}
              </div>
            </div>
            <div className="card dash-card accent-amber">
              <div className="card-top">
                <span className="card-icon">⚠️</span>
                <span className="card-label">{t(lang, 'expiringValue')}</span>
              </div>
              <div className="card-value">{fmt(stockData.totals.cost_expiring)}</div>
              <div className="card-sub">{t(lang, 'currency')}</div>
            </div>
            <div className="card dash-card accent-red">
              <div className="card-top">
                <span className="card-icon">⛔</span>
                <span className="card-label">{t(lang, 'expiredValue')}</span>
              </div>
              <div className="card-value">{fmt(stockData.totals.cost_expired)}</div>
              <div className="card-sub">{t(lang, 'currency')}</div>
            </div>
          </div>
          <div className="panel">
            <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'medicine')}</th>
                  <th>{t(lang, 'qty')}</th>
                  <th>{t(lang, 'totalStockValue')}</th>
                  <th>{t(lang, 'saleValue')}</th>
                  <th>{t(lang, 'expectedProfit')}</th>
                </tr>
              </thead>
              <tbody>
                {stockData.medicines.map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{fmt(m.quantity)}</td>
                    <td>{fmt(m.cost_total)}</td>
                    <td>{fmt(m.sale_value)}</td>
                    <td style={negStyle(m.expected_profit)}>{fmt(m.expected_profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </>
      )}

      {tab === 'daily' && !viewingOther && <DayClosePanel lang={lang} date={date} role={role} />}
      {tab === 'daily' && viewingOther && <p className="muted">{t(lang, 'dayCloseOwnBranchOnly')}</p>}

      {tab === 'daily' && summary && (
        <div className="panel">
          <div className="panel-head">
            <h3 style={{ marginTop: 0 }}>🧾 {t(lang, 'recentBills')}</h3>
            <span className="count-badge neutral">{daySales.length}</span>
          </div>
          <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'invoice')}</th>
                <th>{t(lang, 'customer')}</th>
                <th>{t(lang, 'seller')}</th>
                <th>{t(lang, 'lineTotal')}</th>
                <th>{t(lang, 'returnsLabel')}</th>
                <th>{t(lang, 'netCol')}</th>
              </tr>
            </thead>
            <tbody>
              {daySales.map((s) => {
                const refunded = Number(s.refunded_total || 0);
                return (
                  <tr key={s.id}>
                    <td>
                      {s.invoice_no}
                      <span className="muted"> · {String(s.sale_date).slice(11, 16)}</span>
                    </td>
                    <td>{s.customer_name || t(lang, 'walkIn')}</td>
                    <td>{s.seller_name || '—'}</td>
                    <td>{fmt(Number(s.net_total))}</td>
                    <td>{refunded > 0 ? fmt(refunded) : '—'}</td>
                    <td>{fmt(Number(s.net_total) - refunded)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td colSpan={3}>{t(lang, 'lineTotal')}</td>
                <td>{fmt(daySales.reduce((sum, s) => sum + Number(s.net_total), 0))}</td>
                <td>{fmt(daySales.reduce((sum, s) => sum + Number(s.refunded_total || 0), 0))}</td>
                <td>
                  {fmt(
                    daySales.reduce(
                      (sum, s) => sum + Number(s.net_total) - Number(s.refunded_total || 0),
                      0
                    )
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      )}

      {tab === 'monthly' && summary && prevSummary && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>
            📊 {t(lang, 'prevMonthTitle')} — {prevLabel}
          </h3>
          <table>
            <thead>
              <tr>
                <th></th>
                <th>{t(lang, 'thisMonth')}</th>
                <th>{t(lang, 'prevMonth')}</th>
                <th>{t(lang, 'changeCol')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t(lang, 'revenue')}</td>
                <td>{fmt(summary.revenue)}</td>
                <td>{fmt(prevSummary.revenue)}</td>
                <td>{changeCell(summary.revenue, prevSummary.revenue)}</td>
              </tr>
              <tr>
                <td>{t(lang, 'profit')}</td>
                <td style={negStyle(summary.profit)}>{fmt(summary.profit)}</td>
                <td style={negStyle(prevSummary.profit)}>{fmt(prevSummary.profit)}</td>
                <td>{changeCell(summary.profit, prevSummary.profit)}</td>
              </tr>
              <tr>
                <td>{t(lang, 'salesCount')}</td>
                <td>{fmt(summary.sales_count)}</td>
                <td>{fmt(prevSummary.sales_count)}</td>
                <td>{changeCell(summary.sales_count, prevSummary.sales_count)}</td>
              </tr>
              <tr>
                <td>{t(lang, 'itemsSold')}</td>
                <td>{fmt(summary.items_sold)}</td>
                <td>{fmt(prevSummary.items_sold)}</td>
                <td>{changeCell(summary.items_sold, prevSummary.items_sold)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {(tab === 'monthly' || tab === 'weekly' || tab === 'range') && summary && (
        <div className="panel">
          {days.length > 0 && (
            <BarChart
              points={days.map((d) => ({
                label: String(d.day).slice(5),
                revenue: d.revenue,
                profit: d.profit,
              }))}
              revLabel={t(lang, 'revenue')}
              profitLabel={t(lang, 'profit')}
            />
          )}
          <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'dateLabel')}</th>
                <th>{t(lang, 'salesCount')}</th>
                <th>{t(lang, 'revenue')}</th>
                <th>{t(lang, 'cost')}</th>
                <th>{t(lang, 'profit')}</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.day}>
                  <td>{String(d.day).slice(0, 10)}</td>
                  <td>{fmt(d.sales_count)}</td>
                  <td>{fmt(d.revenue)}</td>
                  <td>{fmt(d.cost_total)}</td>
                  <td style={negStyle(d.profit)}>{fmt(d.profit)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td>{t(lang, 'lineTotal')}</td>
                <td>{fmt(days.reduce((sum, d) => sum + Number(d.sales_count), 0))}</td>
                <td>{fmt(days.reduce((sum, d) => sum + Number(d.revenue), 0))}</td>
                <td>{fmt(days.reduce((sum, d) => sum + Number(d.cost_total), 0))}</td>
                <td>{fmt(days.reduce((sum, d) => sum + Number(d.profit), 0))}</td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      )}

      {tab === 'yearly' && summary && (
        <div className="panel">
          {months.length > 0 && (
            <BarChart
              points={months.map((m) => ({
                label: `${year}-${String(m.month).padStart(2, '0')}`,
                revenue: m.revenue,
                profit: m.profit,
              }))}
              revLabel={t(lang, 'revenue')}
              profitLabel={t(lang, 'profit')}
            />
          )}
          <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'month')}</th>
                <th>{t(lang, 'salesCount')}</th>
                <th>{t(lang, 'revenue')}</th>
                <th>{t(lang, 'cost')}</th>
                <th>{t(lang, 'profit')}</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <td>
                    {year}-{String(m.month).padStart(2, '0')}
                  </td>
                  <td>{fmt(m.sales_count)}</td>
                  <td>{fmt(m.revenue)}</td>
                  <td>{fmt(m.cost_total)}</td>
                  <td style={negStyle(m.profit)}>{fmt(m.profit)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td>{t(lang, 'lineTotal')}</td>
                <td>{fmt(months.reduce((sum, m) => sum + Number(m.sales_count), 0))}</td>
                <td>{fmt(months.reduce((sum, m) => sum + Number(m.revenue), 0))}</td>
                <td>{fmt(months.reduce((sum, m) => sum + Number(m.cost_total), 0))}</td>
                <td>{fmt(months.reduce((sum, m) => sum + Number(m.profit), 0))}</td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      )}

      {tab !== 'stock' && summary && medRows.length > 0 && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>
            {t(lang, 'topMedicines')} <span className="count-badge neutral">{medRows.length}</span>
          </h3>
          <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'medicine')}</th>
                <th>{t(lang, 'qty')}</th>
                <th>{t(lang, 'revenue')}</th>
                <th>{t(lang, 'cost')}</th>
                <th>{t(lang, 'profit')}</th>
              </tr>
            </thead>
            <tbody>
              {medRows.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{fmt(m.quantity)}</td>
                  <td>{fmt(m.revenue)}</td>
                  <td>{fmt(m.cost_total)}</td>
                  <td style={negStyle(m.profit)}>{fmt(m.profit)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td>{t(lang, 'lineTotal')}</td>
                <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.quantity), 0))}</td>
                <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.revenue), 0))}</td>
                <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.cost_total), 0))}</td>
                <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.profit), 0))}</td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      )}

      {tab !== 'stock' && summary && purchRows.length > 0 && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>
            {t(lang, 'purchasesInPeriod')}{' '}
            <span className="count-badge neutral">{purchRows.length}</span>
          </h3>
          <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'supplier')}</th>
                <th>{t(lang, 'salesCount')}</th>
                <th>{t(lang, 'bought')}</th>
                <th>{t(lang, 'returnsLabel')}</th>
                <th>{t(lang, 'netBought')}</th>
                <th>{t(lang, 'paidCol')}</th>
              </tr>
            </thead>
            <tbody>
              {purchRows.map((r) => (
                <tr key={r.id || 'none'}>
                  <td>{r.name}</td>
                  <td>{fmt(r.bills)}</td>
                  <td>{fmt(r.bought)}</td>
                  <td>{fmt(r.returned)}</td>
                  <td>{fmt(r.net)}</td>
                  <td>{fmt(r.paid)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700 }}>
                <td>{t(lang, 'lineTotal')}</td>
                <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.bills), 0))}</td>
                <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.bought), 0))}</td>
                <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.returned), 0))}</td>
                <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.net), 0))}</td>
                <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.paid), 0))}</td>
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      )}

      {printing &&
        tab !== 'stock' &&
        summary &&
        createPortal(
          <div id="report-print" dir={lang === 'en' ? 'ltr' : 'rtl'}>
            <div className="print-head">
              <div className="print-org">{t(lang, 'appName')}</div>
              <div className="print-meta">
                <span>
                  {t(lang, 'branchCol')}: {printBranch?.name || '—'}
                </span>
                {printBranch?.phone && (
                  <span>
                    {t(lang, 'phone')}: {printBranch.phone}
                  </span>
                )}
                <span>
                  {t(lang, 'dateLabel')}: {todayStr()}
                </span>
              </div>
              <div className="print-title">
                {t(lang, 'reports')} — {periodTitle}
              </div>
            </div>
            <table className="print-summary">
              <tbody>
                <tr>
                  <td>{t(lang, 'revenue')}</td>
                  <td>
                    {fmt(summary.revenue)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'cost')}</td>
                  <td>
                    {fmt(summary.cost_total)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr className="profit-row">
                  <td>{t(lang, 'profit')}</td>
                  <td>
                    {fmt(summary.profit)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'profitMargin')}</td>
                  <td>
                    {summary.revenue !== 0
                      ? Math.round((summary.profit / summary.revenue) * 1000) / 10
                      : 0}
                    %
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'salesCount')}</td>
                  <td>{fmt(summary.sales_count)}</td>
                </tr>
                <tr>
                  <td>{t(lang, 'itemsSold')}</td>
                  <td>{fmt(summary.items_sold)}</td>
                </tr>
                {Number(summary.discount_total) > 0 && (
                  <tr>
                    <td>{t(lang, 'discount')}</td>
                    <td>
                      {fmt(summary.discount_total)} {t(lang, 'currency')}
                    </td>
                  </tr>
                )}
                {Number(summary.returns_total || 0) > 0 && (
                  <tr>
                    <td>{t(lang, 'returnsLabel')}</td>
                    <td>
                      {fmt(summary.returns_total || 0)} {t(lang, 'currency')} (
                      {fmt(summary.returned_items || 0)})
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {tab === 'monthly' && prevSummary && (
              <>
                <div className="print-section">
                  {t(lang, 'prevMonthTitle')} — {prevLabel}
                </div>
                <table className="print-nums">
                  <thead>
                    <tr>
                      <th></th>
                      <th>{t(lang, 'thisMonth')}</th>
                      <th>{t(lang, 'prevMonth')}</th>
                      <th>{t(lang, 'changeCol')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{t(lang, 'revenue')}</td>
                      <td>{fmt(summary.revenue)}</td>
                      <td>{fmt(prevSummary.revenue)}</td>
                      <td>{changeCell(summary.revenue, prevSummary.revenue)}</td>
                    </tr>
                    <tr>
                      <td>{t(lang, 'profit')}</td>
                      <td>{fmt(summary.profit)}</td>
                      <td>{fmt(prevSummary.profit)}</td>
                      <td>{changeCell(summary.profit, prevSummary.profit)}</td>
                    </tr>
                    <tr>
                      <td>{t(lang, 'salesCount')}</td>
                      <td>{fmt(summary.sales_count)}</td>
                      <td>{fmt(prevSummary.sales_count)}</td>
                      <td>{changeCell(summary.sales_count, prevSummary.sales_count)}</td>
                    </tr>
                    <tr>
                      <td>{t(lang, 'itemsSold')}</td>
                      <td>{fmt(summary.items_sold)}</td>
                      <td>{fmt(prevSummary.items_sold)}</td>
                      <td>{changeCell(summary.items_sold, prevSummary.items_sold)}</td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
            {tab === 'daily' && (
              <table>
                <thead>
                  <tr>
                    <th>{t(lang, 'invoice')}</th>
                    <th>{t(lang, 'customer')}</th>
                    <th>{t(lang, 'seller')}</th>
                    <th className="num">{t(lang, 'lineTotal')}</th>
                    <th className="num">{t(lang, 'returnsLabel')}</th>
                    <th className="num">{t(lang, 'netCol')}</th>
                  </tr>
                </thead>
                <tbody>
                  {daySales.map((s) => {
                    const refunded = Number(s.refunded_total || 0);
                    return (
                      <tr key={s.id}>
                        <td>
                          {s.invoice_no} · {String(s.sale_date).slice(11, 16)}
                        </td>
                        <td>{s.customer_name || t(lang, 'walkIn')}</td>
                        <td>{s.seller_name || '—'}</td>
                        <td className="num">{fmt(Number(s.net_total))}</td>
                        <td className="num">{refunded > 0 ? fmt(refunded) : '—'}</td>
                        <td className="num">{fmt(Number(s.net_total) - refunded)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>{t(lang, 'lineTotal')}</td>
                    <td className="num">
                      {fmt(daySales.reduce((sum, s) => sum + Number(s.net_total), 0))}
                    </td>
                    <td className="num">
                      {fmt(daySales.reduce((sum, s) => sum + Number(s.refunded_total || 0), 0))}
                    </td>
                    <td className="num">
                      {fmt(
                        daySales.reduce(
                          (sum, s) => sum + Number(s.net_total) - Number(s.refunded_total || 0),
                          0
                        )
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
            {(tab === 'weekly' || tab === 'monthly' || tab === 'range') && (
              <table className="print-nums">
                <thead>
                  <tr>
                    <th>{t(lang, 'dateLabel')}</th>
                    <th>{t(lang, 'salesCount')}</th>
                    <th>{t(lang, 'revenue')}</th>
                    <th>{t(lang, 'cost')}</th>
                    <th>{t(lang, 'profit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((d) => (
                    <tr key={d.day}>
                      <td>{String(d.day).slice(0, 10)}</td>
                      <td>{fmt(d.sales_count)}</td>
                      <td>{fmt(d.revenue)}</td>
                      <td>{fmt(d.cost_total)}</td>
                      <td>{fmt(d.profit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{t(lang, 'lineTotal')}</td>
                    <td>{fmt(days.reduce((sum, d) => sum + Number(d.sales_count), 0))}</td>
                    <td>{fmt(days.reduce((sum, d) => sum + Number(d.revenue), 0))}</td>
                    <td>{fmt(days.reduce((sum, d) => sum + Number(d.cost_total), 0))}</td>
                    <td>{fmt(days.reduce((sum, d) => sum + Number(d.profit), 0))}</td>
                  </tr>
                </tfoot>
              </table>
            )}
            {tab === 'yearly' && (
              <table className="print-nums">
                <thead>
                  <tr>
                    <th>{t(lang, 'month')}</th>
                    <th>{t(lang, 'salesCount')}</th>
                    <th>{t(lang, 'revenue')}</th>
                    <th>{t(lang, 'cost')}</th>
                    <th>{t(lang, 'profit')}</th>
                  </tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month}>
                      <td>
                        {year}-{String(m.month).padStart(2, '0')}
                      </td>
                      <td>{fmt(m.sales_count)}</td>
                      <td>{fmt(m.revenue)}</td>
                      <td>{fmt(m.cost_total)}</td>
                      <td>{fmt(m.profit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>{t(lang, 'lineTotal')}</td>
                    <td>{fmt(months.reduce((sum, m) => sum + Number(m.sales_count), 0))}</td>
                    <td>{fmt(months.reduce((sum, m) => sum + Number(m.revenue), 0))}</td>
                    <td>{fmt(months.reduce((sum, m) => sum + Number(m.cost_total), 0))}</td>
                    <td>{fmt(months.reduce((sum, m) => sum + Number(m.profit), 0))}</td>
                  </tr>
                </tfoot>
              </table>
            )}
            {medRows.length > 0 && (
              <>
                <div className="print-section">{t(lang, 'topMedicines')}</div>
                <table className="print-nums">
                  <thead>
                    <tr>
                      <th>{t(lang, 'medicine')}</th>
                      <th>{t(lang, 'qty')}</th>
                      <th>{t(lang, 'revenue')}</th>
                      <th>{t(lang, 'cost')}</th>
                      <th>{t(lang, 'profit')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {medRows.map((m) => (
                      <tr key={m.id}>
                        <td>{m.name}</td>
                        <td>{fmt(m.quantity)}</td>
                        <td>{fmt(m.revenue)}</td>
                        <td>{fmt(m.cost_total)}</td>
                        <td>{fmt(m.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{t(lang, 'lineTotal')}</td>
                      <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.quantity), 0))}</td>
                      <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.revenue), 0))}</td>
                      <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.cost_total), 0))}</td>
                      <td>{fmt(medRows.reduce((sum, m) => sum + Number(m.profit), 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </>
            )}
            {purchRows.length > 0 && (
              <>
                <div className="print-section">{t(lang, 'purchasesInPeriod')}</div>
                <table className="print-nums">
                  <thead>
                    <tr>
                      <th>{t(lang, 'supplier')}</th>
                      <th>{t(lang, 'bought')}</th>
                      <th>{t(lang, 'returnsLabel')}</th>
                      <th>{t(lang, 'netBought')}</th>
                      <th>{t(lang, 'paidCol')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchRows.map((r) => (
                      <tr key={r.id || 'none'}>
                        <td>{r.name}</td>
                        <td>{fmt(r.bought)}</td>
                        <td>{fmt(r.returned)}</td>
                        <td>{fmt(r.net)}</td>
                        <td>{fmt(r.paid)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>{t(lang, 'lineTotal')}</td>
                      <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.bought), 0))}</td>
                      <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.returned), 0))}</td>
                      <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.net), 0))}</td>
                      <td>{fmt(purchRows.reduce((sum, r) => sum + Number(r.paid), 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </>
            )}
            <div className="print-footer">
              {t(lang, 'generatedOn')}: {kabulNowStr()}
            </div>
            <div className="print-signatures">
              <div className="print-sign">{t(lang, 'signPrepared')}</div>
              <div className="print-sign">{t(lang, 'signManager')}</div>
            </div>
            <div className="print-dev">{t(lang, 'printDevLine')}</div>
          </div>,
          document.body
        )}

      {printing &&
        tab === 'stock' &&
        stockData &&
        createPortal(
          <div id="report-print" dir={lang === 'en' ? 'ltr' : 'rtl'}>
            <div className="print-head">
              <div className="print-org">{t(lang, 'appName')}</div>
              <div className="print-meta">
                <span>
                  {t(lang, 'branchCol')}: {printBranch?.name || '—'}
                </span>
                {printBranch?.phone && (
                  <span>
                    {t(lang, 'phone')}: {printBranch.phone}
                  </span>
                )}
                <span>
                  {t(lang, 'dateLabel')}: {todayStr()}
                </span>
              </div>
              <div className="print-title">
                {t(lang, 'reports')} — {t(lang, 'stockValue')}
              </div>
            </div>
            <table className="print-summary">
              <tbody>
                <tr>
                  <td>{t(lang, 'totalStockValue')}</td>
                  <td>
                    {fmt(stockData.totals.cost_total)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'saleValue')}</td>
                  <td>
                    {fmt(stockData.totals.sale_value)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr className="profit-row">
                  <td>{t(lang, 'expectedProfit')}</td>
                  <td>
                    {fmt(stockData.totals.expected_profit)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'expiringValue')}</td>
                  <td>
                    {fmt(stockData.totals.cost_expiring)} {t(lang, 'currency')}
                  </td>
                </tr>
                <tr>
                  <td>{t(lang, 'expiredValue')}</td>
                  <td>
                    {fmt(stockData.totals.cost_expired)} {t(lang, 'currency')}
                  </td>
                </tr>
              </tbody>
            </table>
            <table className="print-nums">
              <thead>
                <tr>
                  <th>{t(lang, 'medicine')}</th>
                  <th>{t(lang, 'qty')}</th>
                  <th>{t(lang, 'totalStockValue')}</th>
                  <th>{t(lang, 'saleValue')}</th>
                  <th>{t(lang, 'expectedProfit')}</th>
                </tr>
              </thead>
              <tbody>
                {stockData.medicines.map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{fmt(m.quantity)}</td>
                    <td>{fmt(m.cost_total)}</td>
                    <td>{fmt(m.sale_value)}</td>
                    <td>{fmt(m.expected_profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="print-footer">
              {t(lang, 'generatedOn')}: {kabulNowStr()}
            </div>
            <div className="print-signatures">
              <div className="print-sign">{t(lang, 'signPrepared')}</div>
              <div className="print-sign">{t(lang, 'signManager')}</div>
            </div>
            <div className="print-dev">{t(lang, 'printDevLine')}</div>
          </div>,
          document.body
        )}
    </>
  );
}

function CustomersPage({ lang, role }: { lang: Lang; role: string }) {
  // A cashier adds and views customers; editing, deleting and collecting
  // credit need a pharmacist or admin (the server enforces this too).
  const canManage = role !== 'cashier';
  const [rows, setRows] = useState<CustomerFull[]>([]);
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [history, setHistory] = useState<{
    customer: CustomerFull;
    totals: { bills: number; total_spent: number };
    sales: CustomerHistorySale[];
  } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [dueFilter, setDueFilter] = useState<'all' | 'due'>('all');
  const [paySaleId, setPaySaleId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMsg, setPayMsg] = useState('');
  const [payError, setPayError] = useState('');
  const [payBusy, setPayBusy] = useState(false);

  const load = async () => {
    const data = await api.get('/customers');
    setRows(data.customers as CustomerFull[]);
  };

  useEffect(() => {
    load().catch((err) => setError(err instanceof Error ? err.message : 'Error'));
  }, []);

  const q = query.trim().toLowerCase();
  const filtered = rows.filter(
    (r) =>
      (!q ||
        r.name.toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q)) &&
      (dueFilter === 'all' ? true : Number(r.due_total || 0) > 0)
  );
  const withDueCount = rows.filter((r) => Number(r.due_total || 0) > 0).length;
  // Signed dues must not cancel each other out in the header: what
  // customers owe is one figure, what the pharmacy owes them (credit)
  // is another.
  const totalDue = rows.reduce((sum, r) => sum + Math.max(0, Number(r.due_total || 0)), 0);
  const totalCredit = rows.reduce((sum, r) => sum + Math.max(0, -Number(r.due_total || 0)), 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!name.trim()) {
      setError(t(lang, 'nameRequired'));
      return;
    }
    if (!validPhone(phone)) {
      setError(t(lang, 'phoneInvalid'));
      return;
    }
    setBusy(true);
    try {
      await api.post('/customers', {
        name: name.trim(),
        phone: phone.trim() || undefined,
      });
      setMsg(t(lang, 'customerAdded'));
      setName('');
      setPhone('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  const selectCustomer = async (c: CustomerFull) => {
    setError('');
    setDeletingId('');
    setEditingId('');
    setSelectedId(c.id);
    setHistoryLoading(true);
    try {
      const data = await api.get(`/customers/${c.id}/history`);
      setHistory({
        customer: data.customer as CustomerFull,
        totals: data.totals as { bills: number; total_spent: number },
        sales: data.sales as CustomerHistorySale[],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
      setHistory(null);
    }
    setHistoryLoading(false);
  };

  const startEdit = (c: CustomerFull) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditPhone(c.phone || '');
    setDeletingId('');
    setError('');
    setMsg('');
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    if (!editName.trim()) {
      setError(t(lang, 'nameRequired'));
      return;
    }
    if (!validPhone(editPhone)) {
      setError(t(lang, 'phoneInvalid'));
      return;
    }
    setBusy(true);
    try {
      await api.put(`/customers/${editingId}`, {
        name: editName.trim(),
        phone: editPhone.trim() || undefined,
      });
      setMsg(t(lang, 'customerUpdated'));
      setEditingId('');
      await load();
      if (selectedId === editingId) {
        const c = rows.find((r) => r.id === editingId);
        if (c) await selectCustomer({ ...c, name: editName.trim(), phone: editPhone.trim() || null });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  // Collect credit right here: a payment against one of this customer's
  // bills, using the same guarded endpoint as the Sales page (the server
  // rejects anything above what is still due on the bill).
  const submitPayment = async () => {
    if (!history || !paySaleId) return;
    setPayError('');
    setPayMsg('');
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError(t(lang, 'paidAmount'));
      return;
    }
    setPayBusy(true);
    try {
      await api.post(`/sales/${paySaleId}/payment`, { amount });
      setPayMsg(t(lang, 'paymentDone'));
      setPayAmount('');
      setPaySaleId('');
      await load();
      await selectCustomer(history.customer);
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Error');
    }
    setPayBusy(false);
  };

  const removeCustomer = async (id: string) => {
    setError('');
    setMsg('');
    setBusy(true);
    try {
      await api.del(`/customers/${id}`);
      setMsg(t(lang, 'customerDeleted'));
      setDeletingId('');
      if (selectedId === id) {
        setSelectedId('');
        setHistory(null);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  return (
    <>
      <div className="dash-head">
        <h2>
          {t(lang, 'customers')} <span className="count-badge neutral">{rows.length}</span>
        </h2>
        {!formOpen && (
          <button
            className="btn-primary"
            style={{ width: 'auto', marginTop: 0 }}
            onClick={() => {
              setError('');
              setMsg('');
              setFormOpen(true);
            }}
          >
            ➕ {t(lang, 'addCustomer')}
          </button>
        )}
      </div>
      <div className="cards dash-cards">
        <div className="card dash-card accent-blue">
          <div className="card-top">
            <span className="card-icon">👥</span>
            <span className="card-label">{t(lang, 'customers')}</span>
          </div>
          <div className="card-value">{fmt(rows.length)}</div>
        </div>
        <div className="card dash-card accent-amber">
          <div className="card-top">
            <span className="card-icon">⚠️</span>
            <span className="card-label">{t(lang, 'withDue')}</span>
          </div>
          <div className="card-value">{fmt(withDueCount)}</div>
        </div>
        <div className="card dash-card accent-red">
          <div className="card-top">
            <span className="card-icon">💸</span>
            <span className="card-label">{t(lang, 'dueAmount')}</span>
          </div>
          <div className="card-value">{fmt(totalDue)}</div>
          <div className="card-sub">
            {t(lang, 'currency')} · {t(lang, 'credit')}: {fmt(totalCredit)}
          </div>
        </div>
      </div>
      {error && <div className="error-box">{error}</div>}
      {msg && <div className="success-box">{msg}</div>}

      {formOpen && (
      <div className="panel">
        <h3>➕ {t(lang, 'addCustomer')}</h3>
        <form onSubmit={submit}>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'name')} *</label>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>{t(lang, 'phone')}</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={10} inputMode="numeric" />
            </div>
          </div>
          <button className="btn-save" type="submit" disabled={busy}>
            {busy ? t(lang, 'loading') : t(lang, 'save')}
          </button>{' '}
          <button
            className="btn-secondary"
            type="button"
            onClick={() => setFormOpen(false)}
          >
            {t(lang, 'cancel')}
          </button>
        </form>
      </div>
      )}

      <div className="panel">
        <div className="med-toolbar">
          <input
            className="search-input"
            placeholder={t(lang, 'searchCustomer')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button
            type="button"
            className={`chip ${dueFilter === 'all' ? 'active' : ''}`}
            onClick={() => setDueFilter('all')}
          >
            {t(lang, 'allFilter')} ({rows.length})
          </button>
          <button
            type="button"
            className={`chip ${dueFilter === 'due' ? 'active' : ''}`}
            onClick={() => setDueFilter('due')}
          >
            {t(lang, 'withDue')} ({withDueCount})
          </button>
        </div>
        {filtered.length === 0 ? (
          <p className="muted" style={{ fontSize: 15 }}>
            {t(lang, 'noCustomers')}
          </p>
        ) : (
          <div className="table-scroll rows-6" style={{ maxHeight: 320, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'name')}</th>
                <th>{t(lang, 'phone')}</th>
                <th>{t(lang, 'dueAmount')}</th>
                <th>{t(lang, 'registeredOn')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr
                  key={r.id}
                  className={selectedId === r.id ? 'highlight' : ''}
                  onClick={() => selectCustomer(r)}
                  style={{ cursor: 'pointer' }}
                >
                  <td>{r.name}</td>
                  <td>{r.phone || '—'}</td>
                  <td>
                    {Number(r.due_total || 0) > 0 ? (
                      <span className="badge warning">
                        {t(lang, 'credit')}: {fmt(Number(r.due_total))} {t(lang, 'currency')}
                      </span>
                    ) : Number(r.due_total || 0) < 0 ? (
                      <span className="badge ok">
                        {t(lang, 'credit')}: {fmt(Math.abs(Number(r.due_total)))} {t(lang, 'currency')}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>{String(r.created_at).slice(0, 10)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {editingId === r.id ? (
                      <form
                        onSubmit={saveEdit}
                        style={{ display: 'flex', gap: 6, alignItems: 'center' }}
                      >
                        <input
                          className="cell-input"
                          style={{ width: 130 }}
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                        <input
                          className="cell-input"
                          style={{ width: 110 }}
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          maxLength={10}
                          inputMode="numeric"
                        />
                        <button className="btn-save" type="submit" disabled={busy}>
                          {t(lang, 'save')}
                        </button>
                        <button
                          className="btn-secondary"
                          type="button"
                          onClick={() => setEditingId('')}
                        >
                          {t(lang, 'cancel')}
                        </button>
                      </form>
                    ) : deletingId === r.id ? (
                      <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span style={{ fontSize: 13 }}>{t(lang, 'confirmDelete')}</span>
                        <button
                          className="btn-remove action-delete-btn armed"
                          onClick={() => removeCustomer(r.id)}
                          disabled={busy}
                        >
                          {'🗑️'}
                        </button>
                        <button className="btn-secondary" onClick={() => setDeletingId('')}>
                          {t(lang, 'cancel')}
                        </button>
                      </span>
                    ) : canManage ? (
                      <span style={{ display: 'flex', gap: 6 }}>
                        <button className="btn-secondary action-edit-btn" onClick={() => startEdit(r)}>
                          {'✏️'}
                        </button>
                        <button className="btn-remove action-delete-btn" onClick={() => setDeletingId(r.id)}>
                          {'🗑️'}
                        </button>
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>🧾 {t(lang, 'purchaseHistory')}</h3>
          {history && (
            <button
              className="link-btn"
              onClick={() => {
                setHistory(null);
                setSelectedId('');
                setPaySaleId('');
                setPayMsg('');
                setPayError('');
              }}
            >
              ✕ {t(lang, 'closeBtn')}
            </button>
          )}
        </div>
        {!history && !historyLoading && (
          <p className="muted" style={{ fontSize: 15 }}>
            {t(lang, 'selectCustomer')}
          </p>
        )}
        {historyLoading && <p className="muted">{t(lang, 'loading')}</p>}
        {history && (
          <>
            <div className="cards dash-cards">
              <div className="card dash-card accent-blue">
                <div className="card-top">
                  <span className="card-icon">👤</span>
                  <span className="card-label">{t(lang, 'customer')}</span>
                </div>
                <div className="card-value" style={{ fontSize: 20 }}>
                  {history.customer.name}
                </div>
                <div className="card-sub">{history.customer.phone || '—'}</div>
              </div>
              <div className="card dash-card accent-purple">
                <div className="card-top">
                  <span className="card-icon">🧾</span>
                  <span className="card-label">{t(lang, 'billsCount')}</span>
                </div>
                <div className="card-value">{fmt(history.totals.bills)}</div>
              </div>
              <div className="card dash-card accent-green">
                <div className="card-top">
                  <span className="card-icon">💰</span>
                  <span className="card-label">{t(lang, 'totalSpent')}</span>
                </div>
                <div className="card-value">{fmt(history.totals.total_spent)}</div>
                <div className="card-sub">{t(lang, 'currency')}</div>
              </div>
              <div className="card dash-card accent-amber">
                <div className="card-top">
                  <span className="card-icon">💸</span>
                  <span className="card-label">{t(lang, 'dueAmount')}</span>
                </div>
                <div className="card-value">
                  {fmt(
                    history.sales.reduce((sum, s) => sum + Number(s.due_amount || 0), 0)
                  )}
                </div>
                <div className="card-sub">{t(lang, 'currency')}</div>
              </div>
            </div>
            {payError && <div className="error-box">{payError}</div>}
            {payMsg && <div className="success-box">{payMsg}</div>}
            {history.sales.length === 0 ? (
              <p className="muted" style={{ fontSize: 15 }}>
                {t(lang, 'noPurchases')}
              </p>
            ) : (
              <>
                <div className="table-scroll rows-6" style={{ maxHeight: 268, overflowY: 'auto', overflowX: 'auto', border: '1px solid #cbd5e1', borderRadius: 10 }}>
                <table>
                  <thead>
                    <tr>
                      <th>{t(lang, 'invoice')}</th>
                      <th>{t(lang, 'dateLabel')}</th>
                      <th>{t(lang, 'qty')}</th>
                      <th>{t(lang, 'lineTotal')}</th>
                      <th>{t(lang, 'paidTotal')}</th>
                      <th>{t(lang, 'due')}</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.sales.map((s) => {
                      const due = Number(s.due_amount || 0);
                      return (
                        <tr key={s.id}>
                          <td>
                            {s.invoice_no}
                            {s.voided ? (
                              <span className="badge danger" style={{ marginInlineStart: 6 }}>
                                {t(lang, 'voidedFull')}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {String(s.sale_date).slice(0, 10)} {String(s.sale_date).slice(11, 16)}
                          </td>
                          <td>{fmt(Number(s.items))}</td>
                          <td>{fmt(Number(s.net_total))}</td>
                          <td>{fmt(Number(s.paid_total || 0))}</td>
                          <td>
                            {due > 0 ? (
                              <span className="badge warning">{fmt(due)}</span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}

// Saves a blob letting the user pick the location (any folder, USB drive,
// ...). Chrome/Edge show the native Save dialog; other browsers fall back
// to the normal download into the Downloads folder. Returns how the file
// was saved, or null when the user closed the Save dialog (not an error).
async function saveBlobWithPicker(blob: Blob, name: string): Promise<'picker' | 'fallback' | null> {
  const picker = (
    window as unknown as {
      showSaveFilePicker?: (opts: Record<string, unknown>) => Promise<{
        createWritable: () => Promise<{
          write: (data: Blob) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    }
  ).showSaveFilePicker;
  if (picker) {
    try {
      const handle = await picker({
        suggestedName: name,
        types: [
          {
            description: 'SQL backup',
            accept: { 'application/sql': ['.sql'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'picker';
    } catch (pickErr) {
      // Closing the Save dialog is not an error — just do nothing.
      if ((pickErr as Error).name !== 'AbortError') throw pickErr;
      return null;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return 'fallback';
}

interface AutoBackupConfig {
  enabled: boolean;
  folder: string;
  keep: number;
  lastRun: string | null;
  lastFile: string | null;
  lastError: string | null;
}

interface AutoBackupFile {
  name: string;
  size: number;
  mtime: string;
}

function BackupPage({
  lang,
  isAdmin,
  onLogout,
}: {
  lang: Lang;
  isAdmin: boolean;
  onLogout: () => void;
}) {
  const [dlBusy, setDlBusy] = useState(false);
  const [dlMsg, setDlMsg] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [rsBusy, setRsBusy] = useState(false);
  const [rsMsg, setRsMsg] = useState('');
  const [error, setError] = useState('');

  const download = async () => {
    setError('');
    setDlMsg('');
    setDlBusy(true);
    try {
      const { blob, name } = await api.downloadBlob('/backup/download', 'pharmacy_db.sql');
      const how = await saveBlobWithPicker(blob, name);
      if (how === 'picker') setDlMsg(t(lang, 'backupDone'));
      else if (how === 'fallback') setDlMsg(`${t(lang, 'backupDone')} — ${name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setDlBusy(false);
  };

  const [autoCfg, setAutoCfg] = useState<AutoBackupConfig | null>(null);
  const [autoForm, setAutoForm] = useState({ enabled: true, folder: '', keep: 7 });
  const [autoFiles, setAutoFiles] = useState<AutoBackupFile[]>([]);
  const [autoMsg, setAutoMsg] = useState('');
  const [autoBusy, setAutoBusy] = useState(false);

  const loadAuto = async () => {
    try {
      const cfg = await api.get('/backup/auto/config');
      setAutoCfg(cfg.config as AutoBackupConfig);
      setAutoForm({
        enabled: cfg.config.enabled,
        folder: cfg.config.folder,
        keep: cfg.config.keep,
      });
      const files = await api.get('/backup/auto/files');
      setAutoFiles((files.files || []) as AutoBackupFile[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  useEffect(() => {
    if (isAdmin) loadAuto();
  }, [isAdmin]);

  const saveAuto = async () => {
    setError('');
    setAutoMsg('');
    setAutoBusy(true);
    try {
      const res = await api.put('/backup/auto/config', autoForm);
      setAutoCfg(res.config as AutoBackupConfig);
      setAutoMsg(t(lang, 'autoBackupSaved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setAutoBusy(false);
  };

  const runAutoNow = async () => {
    setError('');
    setAutoMsg('');
    setAutoBusy(true);
    try {
      await api.post('/backup/auto/run', {});
      setAutoMsg(t(lang, 'autoBackupDone'));
      await loadAuto();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setAutoBusy(false);
  };

  const downloadAutoFile = async (fileName: string) => {
    setError('');
    try {
      const { blob, name } = await api.downloadBlob(
        `/backup/auto/files/${encodeURIComponent(fileName)}`,
        fileName
      );
      if (await saveBlobWithPicker(blob, name)) setAutoMsg(t(lang, 'backupDone'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
  };

  const startRestore = () => {
    setError('');
    setRsMsg('');
    if (!file) {
      setError(t(lang, 'noFile'));
      return;
    }
    setConfirming(true);
  };

  const restore = async () => {
    if (!file) return;
    setError('');
    setRsBusy(true);
    try {
      const text = await file.text();
      await api.postText('/backup/restore', text);
      setRsMsg(t(lang, 'restoreDone'));
      setConfirming(false);
      window.setTimeout(onLogout, 3500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
      setRsBusy(false);
    }
  };

  return (
    <>
      <h2>{t(lang, 'backup')}</h2>
      {error && <div className="error-box">{error}</div>}

      <div className="panel" style={{ marginTop: 0 }}>
        <h3>⬇️ {t(lang, 'downloadBackup')}</h3>
        <p className="muted" style={{ fontSize: 15 }}>
          {t(lang, 'backupDesc')}
        </p>
        {dlMsg && <div className="success-box">{dlMsg}</div>}
        <button className="btn-save" onClick={download} disabled={dlBusy}>
          {dlBusy ? t(lang, 'loading') : `⬇️ ${t(lang, 'downloadBackup')}`}
        </button>
      </div>

      {isAdmin && (
      <div className="panel">
        <h3>🕐 {t(lang, 'autoBackup')}</h3>
        <p className="muted" style={{ fontSize: 15 }}>
          {t(lang, 'autoBackupDesc')}
        </p>
        {autoCfg && (
          <p className="muted" style={{ fontSize: 15 }}>
            {t(lang, 'autoBackupLast')}:{' '}
            {autoCfg.lastFile
              ? `${autoCfg.lastFile}${autoCfg.lastRun ? ` — ${new Date(autoCfg.lastRun).toLocaleString(undefined, { timeZone: 'Asia/Kabul' })}` : ''}`
              : t(lang, 'autoBackupNever')}
          </p>
        )}
        {autoCfg && autoCfg.lastError && (
          <div className="error-box">
            {t(lang, 'autoBackupError')}: {autoCfg.lastError}
          </div>
        )}
        {autoMsg && <div className="success-box">{autoMsg}</div>}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
          <input
            type="checkbox"
            checked={autoForm.enabled}
            onChange={(e) => setAutoForm({ ...autoForm, enabled: e.target.checked })}
          />
          {t(lang, 'autoBackupEnabled')}
        </label>
        <div className="field">
          <label>{t(lang, 'autoBackupFolder')}</label>
          <input
            value={autoForm.folder}
            onChange={(e) => setAutoForm({ ...autoForm, folder: e.target.value })}
            dir="ltr"
            style={{ textAlign: 'left' }}
          />
        </div>
        <div className="field">
          <label>{t(lang, 'autoBackupKeep')}</label>
          <input
            type="number"
            min={1}
            max={90}
            value={autoForm.keep}
            onChange={(e) => setAutoForm({ ...autoForm, keep: Number(e.target.value) })}
          />
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn-save" onClick={saveAuto} disabled={autoBusy}>
            {autoBusy ? t(lang, 'loading') : t(lang, 'save')}
          </button>
          <button className="btn-secondary" onClick={runAutoNow} disabled={autoBusy}>
            {t(lang, 'autoBackupRunNow')}
          </button>
        </div>
        <h4 style={{ margin: '18px 0 6px' }}>{t(lang, 'autoBackupFiles')}</h4>
        {autoFiles.length === 0 ? (
          <p className="muted">{t(lang, 'noAutoBackups')}</p>
        ) : (
          autoFiles.map((f) => (
            <div
              key={f.name}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '6px 0',
                borderBottom: '1px solid #e5e7eb',
              }}
            >
              <span dir="ltr" style={{ fontSize: 14 }}>
                {f.name} — {fmt(Math.max(1, Math.round(f.size / 1024)))} KB
              </span>
              <button className="btn-secondary" onClick={() => downloadAutoFile(f.name)}>
                ⬇️ {t(lang, 'downloadBackup')}
              </button>
            </div>
          ))
        )}
      </div>
      )}

      {isAdmin && (
      <div className="panel">
        <h3>⬆️ {t(lang, 'restoreBackup')}</h3>
        <p className="muted" style={{ fontSize: 15 }}>
          {t(lang, 'restoreDesc')}
        </p>
        <div className="error-box">{t(lang, 'restoreWarning')}</div>
        <div className="field" style={{ marginTop: 12 }}>
          <label>{t(lang, 'chooseFile')}</label>
          <input
            type="file"
            accept=".sql"
            onChange={(e) => {
              setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null);
              setConfirming(false);
              setError('');
            }}
          />
        </div>
        {file && (
          <p className="muted" style={{ fontSize: 14 }}>
            📄 {file.name} — {fmt(Math.max(1, Math.round(file.size / 1024)))} KB
          </p>
        )}
        {rsMsg && <div className="success-box">{rsMsg}</div>}
        {!confirming ? (
          <button className="btn-secondary" onClick={startRestore} disabled={rsBusy}>
            ⬆️ {t(lang, 'restoreBackup')}
          </button>
        ) : (
          <div style={{ marginTop: 10 }}>
            <p style={{ fontWeight: 600 }}>{t(lang, 'areYouSure')}</p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn-remove" style={{ padding: '8px 18px' }} onClick={restore} disabled={rsBusy}>
                {rsBusy ? t(lang, 'loading') : t(lang, 'confirmRestore')}
              </button>
              <button
                className="btn-secondary"
                onClick={() => setConfirming(false)}
                disabled={rsBusy}
              >
                {t(lang, 'cancel')}
              </button>
            </div>
          </div>
        )}
      </div>
      )}
    </>
  );
}

interface ManagedUser {
  id: string;
  branch_id: string;
  branch_name: string | null;
  full_name: string;
  username: string;
  role: string;
  language: string;
  is_active: number;
  created_at: string;
}

interface AuditEntry {
  id: string;
  created_at: string;
  action: string;
  table_name: string;
  record_id: string | null;
  details: { summary?: string } | string | null;
  full_name: string | null;
  username: string | null;
  branch_name: string | null;
}

function auditSummary(details: AuditEntry['details']): string {
  if (!details) return '';
  if (typeof details === 'string') {
    try {
      const parsed = JSON.parse(details) as { summary?: string };
      return parsed.summary || '';
    } catch {
      return '';
    }
  }
  return details.summary || '';
}

interface BranchInfo {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
}

interface BranchRow extends BranchInfo {
  user_count: number;
}

// The Main Branch admin's review queue: waiting medicines, waiting
// purchases, and days waiting for review — oldest first. Accepting is
// two clicks (the decision cannot be undone); rejecting asks for the
// reason, which the branch sees when it corrects the entry.
function ApprovalsPage({ lang, onChanged }: { lang: Lang; onChanged: () => void }) {
  const [medicines, setMedicines] = useState<PendingMedicine[]>([]);
  const [purchases, setPurchases] = useState<PendingPurchase[]>([]);
  const [days, setDays] = useState<DayReviewRow[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [confirmKey, setConfirmKey] = useState('');
  const [rejectKey, setRejectKey] = useState('');
  const [rejectNote, setRejectNote] = useState('');

  const load = async () => {
    const data = await api.get('/approvals/pending');
    setMedicines(data.medicines as PendingMedicine[]);
    setPurchases(data.purchases as PendingPurchase[]);
    setDays(data.days as DayReviewRow[]);
    setLoaded(true);
  };

  useEffect(() => {
    load().catch((err) => {
      setError(err instanceof Error ? err.message : 'Error');
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (kind: 'medicines' | 'purchases' | 'days', action: 'accept' | 'reject', key: string, body?: unknown) => {
    setError('');
    setMsg('');
    setBusy(true);
    try {
      // Days are reviewed by branch + date in the body, not by id in the path.
      const url = kind === 'days' ? `/approvals/days/${action}` : `/approvals/${kind}/${key}/${action}`;
      await api.post(url, body || {});
      setMsg(t(lang, action === 'accept' ? 'approvedMsg' : 'rejectedMsg'));
      setConfirmKey('');
      setRejectKey('');
      setRejectNote('');
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    }
    setBusy(false);
  };

  const startReject = (key: string) => {
    setConfirmKey('');
    setRejectKey(key);
    setRejectNote('');
    setError('');
    setMsg('');
  };

  const doReject = (kind: 'medicines' | 'purchases' | 'days', key: string, body: unknown) => {
    if (!rejectNote.trim()) {
      setError(t(lang, 'rejectionNoteRequired'));
      return;
    }
    act(kind, 'reject', key, { ...(body as Record<string, unknown>), note: rejectNote.trim() });
  };

  const rejectBox = (kind: 'medicines' | 'purchases' | 'days', key: string, body: unknown) =>
    rejectKey === key ? (
      <div style={{ marginTop: 8 }}>
        <label className="muted" style={{ fontSize: 13 }}>
          {t(lang, 'rejectionNoteLabel')}
        </label>
        <input
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
          placeholder={t(lang, 'rejectionNotePlaceholder')}
          maxLength={255}
          style={{ marginTop: 4 }}
        />
        <div style={{ marginTop: 6 }}>
          <button className="btn small btn-danger" disabled={busy} onClick={() => doReject(kind, key, body)}>
            {t(lang, 'reject')}
          </button>{' '}
          <button className="btn small" disabled={busy} onClick={() => setRejectKey('')}>
            {t(lang, 'cancelBtn')}
          </button>
        </div>
      </div>
    ) : null;

  const actionButtons = (kind: 'medicines' | 'purchases' | 'days', key: string, body: unknown) => (
    <>
      {confirmKey === key ? (
        <button className="btn small action-approve-btn" disabled={busy} onClick={() => act(kind, 'accept', key, body)}>
          {t(lang, 'approveConfirm')}
        </button>
      ) : (
        <button
          className="btn small"
          disabled={busy}
          onClick={() => {
            setRejectKey('');
            setConfirmKey(key);
          }}
        >
          ✅ {t(lang, 'approve')}
        </button>
      )}{' '}
      <button className="btn small btn-danger" disabled={busy} onClick={() => startReject(key)}>
        {t(lang, 'reject')}
      </button>
      {rejectBox(kind, key, body)}
    </>
  );

  const empty = loaded && medicines.length === 0 && purchases.length === 0 && days.length === 0;

  return (
    <>
      <div className="dash-head">
        <h2>🔔 {t(lang, 'unapprovedTransactions')}</h2>
      </div>
      <p className="muted" style={{ fontSize: 15 }}>{t(lang, 'approvalsDesc')}</p>
      <div className="list-toolbar">
        <span></span>
        <span className="toolbar-btns">
          <select defaultValue="30"><option>10</option><option>30</option><option>50</option><option>100</option></select>
          <button type="button" title="Print" onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write('<html><body><h2>' + t(lang, 'unapprovedTransactions') + '</h2>' + medicines.map((m, i) => '<p>' + (i + 1) + '. ' + m.name + '</p>').join('') + purchases.map((x, i) => '<p>' + (i + 1) + '. ' + (x.invoice_no || '') + ' ' + (x.supplier_name || '') + '</p>').join('') + '</body></html>'); w.document.close(); w.print(); } }}>🖨️</button>
          <button type="button" title="PDF" onClick={() => window.print()}>📄</button>
          <button type="button" title="Excel" onClick={() => { const csv = medicines.map((m) => m.name).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'unapproved.csv'; a.click(); }}>📊</button>
          <button type="button" title="Copy" onClick={() => navigator.clipboard?.writeText(medicines.map((m) => m.name).join('\n'))}>📋</button>
        </span>
      </div>
      {error && <div className="error-box">{error}</div>}
      {msg && <div className="success-box">{msg}</div>}
      {!loaded && <p className="muted">{t(lang, 'loading')}</p>}
      {empty && !error && (
        <div className="panel">
          <p style={{ fontSize: 15 }}>{t(lang, 'approvalQueueEmpty')}</p>
        </div>
      )}

      {medicines.length > 0 && (
        <div className="panel">
          <h3>
            💊 {t(lang, 'pendingMedicines')} <span className="count-badge warn">{medicines.length}</span>
          </h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'branchCol')}</th>
                  <th>{t(lang, 'name')}</th>
                  <th>{t(lang, 'company')}</th>
                  <th>{t(lang, 'barcodeLabel')}</th>
                  <th>{t(lang, 'salePrice')}</th>
                  <th>{t(lang, 'minStockLabel')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {medicines.map((m) => (
                  <tr key={m.id}>
                    <td>{m.branch_name}</td>
                    <td style={{ whiteSpace: 'normal' }}>
                      <div>{m.name}</div>
                      <div className="muted" style={{ fontSize: 12.5 }}>{m.generic_name || '—'}</div>
                    </td>
                    <td>{m.company || '—'}</td>
                    <td>{m.barcode || '—'}</td>
                    <td>{fmt(Number(m.sale_price))}</td>
                    <td>{fmt(Number(m.min_stock))}</td>
                    <td style={{ whiteSpace: 'normal', minWidth: 220 }}>
                      {actionButtons('medicines', m.id, {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {purchases.length > 0 && (
        <div className="panel">
          <h3>
            📦 {t(lang, 'pendingPurchases')} <span className="count-badge warn">{purchases.length}</span>
          </h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'branchCol')}</th>
                  <th>{t(lang, 'invoiceNo')}</th>
                  <th>{t(lang, 'supplier')}</th>
                  <th>{t(lang, 'dateLabel')}</th>
                  <th>{t(lang, 'lineTotal')}</th>
                  <th>{t(lang, 'paidAmount')}</th>
                  <th>{t(lang, 'medicine')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((p) => (
                  <tr key={p.id}>
                    <td>{p.branch_name}</td>
                    <td>{p.invoice_no || '—'}</td>
                    <td>{p.supplier_name || '—'}</td>
                    <td>{String(p.purchase_date).slice(0, 10)}</td>
                    <td>{fmt(Number(p.total_amount))}</td>
                    <td>{fmt(Number(p.paid_amount))}</td>
                    <td style={{ whiteSpace: 'normal' }}>
                      {p.items.map((it, i) => (
                        <div key={i} style={{ fontSize: 13.5 }}>
                          {it.medicine_name} × {it.quantity} ({it.batch_no}, {String(it.expiry_date).slice(0, 10)})
                        </div>
                      ))}
                    </td>
                    <td style={{ whiteSpace: 'normal', minWidth: 220 }}>
                      {actionButtons('purchases', p.id, {})}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {days.length > 0 && (
        <div className="panel">
          <h3>
            📅 {t(lang, 'pendingDays')} <span className="count-badge warn">{days.length}</span>
          </h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, 'branchCol')}</th>
                  <th>{t(lang, 'date')}</th>
                  <th>{t(lang, 'todayBills')}</th>
                  <th>{t(lang, 'itemsSold')}</th>
                  <th>{t(lang, 'itemsBought')}</th>
                  <th>{t(lang, 'revenue')}</th>
                  <th>{t(lang, 'profit')}</th>
                  <th>{t(lang, 'purchaseCost')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => {
                  const key = `${d.branch_id}:${d.date}`;
                  return (
                    <tr key={key}>
                      <td>{d.branch_name}</td>
                      <td>{d.date}</td>
                      <td>{fmt(d.summary.sales_count)}</td>
                      <td>{fmt(d.summary.items_sold)}</td>
                      <td>{fmt(d.summary.items_bought)}</td>
                      <td>{fmt(d.summary.revenue)}</td>
                      <td style={d.summary.profit < 0 ? { color: '#dc2626' } : undefined}>{fmt(d.summary.profit)}</td>
                      <td>{fmt(d.summary.purchase_cost)}</td>
                      <td style={{ whiteSpace: 'normal', minWidth: 220 }}>
                        {actionButtons('days', key, { branch_id: d.branch_id, date: d.date })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function SettingsPage({
  lang,
  user,
  setLang,
  isMainAdmin,
  section,
}: {
  lang: Lang;
  user: User;
  setLang: (l: Lang) => void;
  isMainAdmin: boolean;
  section?: string;
}) {
  const isAdmin = user.role === 'admin';
  const [langMsg, setLangMsg] = useState('');
  const [langError, setLangError] = useState('');
  const [srvHost, setSrvHost] = useState(getStoredServerHost());
  const [srvMsg, setSrvMsg] = useState('');

  const [curPw, setCurPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const [branch, setBranch] = useState<BranchInfo | null>(null);
  const [brMsg, setBrMsg] = useState('');
  const [brError, setBrError] = useState('');

  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [brFormOpen, setBrFormOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchRow | null>(null);
  const [brName, setBrName] = useState('');
  const [brPhone, setBrPhone] = useState('');
  const [brAddress, setBrAddress] = useState('');
  const [brListMsg, setBrListMsg] = useState('');
  const [brListError, setBrListError] = useState('');
  const [delBranchId, setDelBranchId] = useState('');

  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [nuName, setNuName] = useState('');
  const [nuUsername, setNuUsername] = useState('');
  const [nuPassword, setNuPassword] = useState('');
  const [nuRole, setNuRole] = useState('cashier');
  const [nuBranch, setNuBranch] = useState('');
  const [usMsg, setUsMsg] = useState('');
  const [usError, setUsError] = useState('');
  const [delUserId, setDelUserId] = useState('');
  const [resetUser, setResetUser] = useState<ManagedUser | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [resetPw2, setResetPw2] = useState('');
  const [resetShowPw, setResetShowPw] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditActions, setAuditActions] = useState<string[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditUser, setAuditUser] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [auditBusy, setAuditBusy] = useState(false);
  const [auditError, setAuditError] = useState('');

  const loadAudit = async (offset: number, append: boolean) => {
    setAuditBusy(true);
    setAuditError('');
    try {
      const q = new URLSearchParams({ limit: '100', offset: String(offset) });
      if (auditUser) q.set('user_id', auditUser);
      if (auditAction) q.set('action', auditAction);
      if (auditFrom) q.set('from', auditFrom);
      if (auditTo) q.set('to', auditTo);
      const data = await api.get(`/settings/audit-log?${q.toString()}`);
      setAuditActions((data.actions || []) as string[]);
      setAuditTotal(data.total as number);
      const entries = (data.entries || []) as AuditEntry[];
      setAuditEntries((prev) => (append ? [...prev, ...entries] : entries));
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Error');
    }
    setAuditBusy(false);
  };

  useEffect(() => {
    if (isAdmin) loadAudit(0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, auditUser, auditAction, auditFrom, auditTo]);

  const roleLabel = (r: string) =>
    r === 'admin'
      ? t(lang, 'roleAdmin')
      : r === 'pharmacist'
        ? t(lang, 'rolePharmacist')
        : t(lang, 'roleCashier');

  const loadUsers = async () => {
    const data = await api.get('/settings/users');
    setUsers(data.users as ManagedUser[]);
  };

  const loadBranches = async () => {
    const data = await api.get('/branches');
    setBranches(data.branches as BranchRow[]);
  };

  useEffect(() => {
    if (!isAdmin) return;
    api
      .get('/settings/branch')
      .then((data) => setBranch(data.branch as BranchInfo))
      .catch((err) => setBrError(err instanceof Error ? err.message : 'Error'));
    loadUsers().catch((err) => setUsError(err instanceof Error ? err.message : 'Error'));
    loadBranches().catch((err) => setBrListError(err instanceof Error ? err.message : 'Error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const chooseLang = async (l: Lang) => {
    setLangError('');
    setLangMsg('');
    try {
      await api.put('/settings/language', { language: l });
      // Apply only after the server saved it, so a failed PUT cannot
      // leave the UI in a language the next login reverts.
      setLang(l);
      setLangMsg(t(l, 'languageSaved'));
    } catch (err) {
      setLangError(err instanceof Error ? err.message : 'Error');
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    setPwError('');
    if (newPw.length < 6) {
      setPwError(t(lang, 'passwordTooShort'));
      return;
    }
    if (newPw !== confirmPw) {
      setPwError(t(lang, 'passwordMismatch'));
      return;
    }
    setPwBusy(true);
    try {
      await api.post('/settings/password', {
        current_password: curPw,
        new_password: newPw,
      });
      setPwMsg(t(lang, 'passwordChanged'));
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Error');
    }
    setPwBusy(false);
  };

  const saveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!branch) return;
    setBrMsg('');
    setBrError('');
    if (branch.phone && !validPhone(branch.phone)) {
      setBrError(t(lang, 'phoneInvalid'));
      return;
    }
    try {
      await api.put('/settings/branch', {
        name: branch.name,
        address: branch.address || undefined,
        phone: branch.phone || undefined,
      });
      setBrMsg(t(lang, 'saved'));
    } catch (err) {
      setBrError(err instanceof Error ? err.message : 'Error');
    }
  };

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsMsg('');
    setUsError('');
    try {
      await api.post('/settings/users', {
        full_name: nuName.trim(),
        username: nuUsername.trim(),
        password: nuPassword,
        role: nuRole,
        branch_id: nuBranch || undefined,
      });
      setUsMsg(t(lang, 'userAdded'));
      setNuName('');
      setNuUsername('');
      setNuPassword('');
      setNuRole('cashier');
      setNuBranch('');
      await loadUsers();
    } catch (err) {
      setUsError(err instanceof Error ? err.message : 'Error');
    }
  };

  const openBranchForm = (b: BranchRow | null) => {
    setBrListMsg('');
    setBrListError('');
    setEditingBranch(b);
    setBrName(b ? b.name : '');
    setBrPhone(b ? b.phone || '' : '');
    setBrAddress(b ? b.address || '' : '');
    setBrFormOpen(true);
  };

  const saveBranchForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBrListMsg('');
    setBrListError('');
    if (brPhone && !validPhone(brPhone)) {
      setBrListError(t(lang, 'phoneInvalid'));
      return;
    }
    try {
      const body = {
        name: brName.trim(),
        address: brAddress.trim() || undefined,
        phone: brPhone.trim() || undefined,
      };
      if (editingBranch) {
        await api.put(`/branches/${editingBranch.id}`, body);
        setBrListMsg(t(lang, 'branchUpdated'));
      } else {
        await api.post('/branches', body);
        setBrListMsg(t(lang, 'branchCreated'));
      }
      setBrFormOpen(false);
      setEditingBranch(null);
      await loadBranches();
    } catch (err) {
      setBrListError(err instanceof Error ? err.message : 'Error');
    }
  };

  const deleteBranch = async (b: BranchRow) => {
    setBrListMsg('');
    setBrListError('');
    try {
      await api.del(`/branches/${b.id}`);
      setBrListMsg(t(lang, 'branchDeleted'));
      setDelBranchId('');
      await loadBranches();
    } catch (err) {
      setBrListError(err instanceof Error ? err.message : 'Error');
    }
  };

  const toggleActive = async (u: ManagedUser) => {
    setUsMsg('');
    setUsError('');
    try {
      await api.patch(`/settings/users/${u.id}/active`, { is_active: !u.is_active });
      await loadUsers();
    } catch (err) {
      setUsError(err instanceof Error ? err.message : 'Error');
    }
  };

  const deleteUser = async (u: ManagedUser) => {
    setUsMsg('');
    setUsError('');
    try {
      await api.del(`/settings/users/${u.id}`);
      setUsMsg(t(lang, 'userDeleted'));
      setDelUserId('');
      if (resetUser?.id === u.id) setResetUser(null);
      await loadUsers();
    } catch (err) {
      setUsError(err instanceof Error ? err.message : 'Error');
    }
  };

  const submitResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setUsMsg('');
    setUsError('');
    if (resetPw.length < 6) {
      setUsError(t(lang, 'passwordTooShort'));
      return;
    }
    if (resetPw !== resetPw2) {
      setUsError(t(lang, 'passwordMismatch'));
      return;
    }
    setResetBusy(true);
    try {
      await api.post(`/settings/users/${resetUser.id}/reset-password`, {
        password: resetPw,
      });
      setUsMsg(t(lang, 'passwordResetDone'));
      setResetUser(null);
      setResetPw('');
      setResetPw2('');
    } catch (err) {
      setUsError(err instanceof Error ? err.message : 'Error');
    }
    setResetBusy(false);
  };

  return (
    <>
      <h2>{t(lang, 'settings')}</h2>


      {isNativeApp() && (
        <div className="panel">
          <h3>🖥️ {t(lang, 'serverAddress')}</h3>
          <p className="muted" style={{ fontSize: 14, marginTop: -6 }}>
            {t(lang, 'serverAddressHint')}
          </p>
          <div className="form-grid">
            <div className="field">
              <input
                value={srvHost}
                onChange={(e) => setSrvHost(e.target.value)}
                placeholder="192.168.1.5"
                autoComplete="off"
              />
            </div>
          </div>
          <button
            className="btn-secondary"
            type="button"
            onClick={() => {
              setServerHost(srvHost);
              setSrvMsg(t(lang, 'saved'));
            }}
          >
            {t(lang, 'save')}
          </button>
          {srvMsg && <div className="success-box">{srvMsg}</div>}
        </div>
      )}

      {(!section || section === 'password') && (
      <div className="panel">
        <h3>🔑 {t(lang, 'changePassword')}</h3>
        <form onSubmit={changePassword}>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'currentPassword')}</label>
              <input type={showPw ? 'text' : 'password'} value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
            </div>
            <div className="field">
              <label>{t(lang, 'newPassword')}</label>
              <input type={showPw ? 'text' : 'password'} value={newPw} onChange={(e) => setNewPw(e.target.value)} required />
            </div>
            <div className="field">
              <label>{t(lang, 'confirmPassword')}</label>
              <input
                type={showPw ? 'text' : 'password'}
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                required
              />
            </div>
          </div>
          <label className="show-pw">
            <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />{' '}
            {t(lang, 'showPassword')}
          </label>
          {pwError && <div className="error-box">{pwError}</div>}
          {pwMsg && <div className="success-box">{pwMsg}</div>}
          <button className="btn-save" type="submit" disabled={pwBusy}>
            {pwBusy ? t(lang, 'loading') : t(lang, 'changePassword')}
          </button>
        </form>
      </div>
      )}

      {(!section || section === 'branch') && isAdmin && branch && (
        <div className="panel">
          <h3>🏥 {t(lang, 'pharmacyInfo')}</h3>
          <form onSubmit={saveBranch}>
            <div className="form-grid">
              <div className="field">
                <label>{t(lang, 'branchName')} *</label>
                <input
                  value={branch.name}
                  onChange={(e) => setBranch({ ...branch, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>{t(lang, 'phone')}</label>
                <input
                  value={branch.phone || ''}
                  onChange={(e) => setBranch({ ...branch, phone: e.target.value })}
                  maxLength={10}
                  inputMode="numeric"
                />
              </div>
              <div className="field">
                <label>{t(lang, 'address')}</label>
                <input
                  value={branch.address || ''}
                  onChange={(e) => setBranch({ ...branch, address: e.target.value })}
                />
              </div>
            </div>
            {brError && <div className="error-box">{brError}</div>}
            {brMsg && <div className="success-box">{brMsg}</div>}
            <button className="btn-save" type="submit">
              {t(lang, 'save')}
            </button>
          </form>
        </div>
      )}

      {(!section || section === 'branch') && isAdmin && isMainAdmin && (
        <div className="panel">
          <h3>🏥 {t(lang, 'branches')}</h3>
          <p className="muted" style={{ fontSize: 14, marginTop: -6 }}>
            {t(lang, 'branchesDesc')}
          </p>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'branchName')}</th>
                <th>{t(lang, 'phone')}</th>
                <th>{t(lang, 'address')}</th>
                <th>{t(lang, 'users')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.id}>
                  <td>
                    {b.name}{' '}
                    {branch && b.id === branch.id && (
                      <span className="badge warning">{t(lang, 'thisBranch')}</span>
                    )}
                  </td>
                  <td>{b.phone || '—'}</td>
                  <td>{b.address || '—'}</td>
                  <td>{b.user_count}</td>
                  <td>
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn-secondary action-edit-btn" onClick={() => openBranchForm(b)}>
                        {'✏️'}
                      </button>
                      {delBranchId === b.id ? (
                        <>
                          <span style={{ fontSize: 13, alignSelf: 'center' }}>
                            {t(lang, 'confirmDeleteIt')}
                          </span>
                          <button className="btn-remove action-delete-btn armed" onClick={() => deleteBranch(b)}>
                            {'🗑️'}
                          </button>
                          <button className="btn-secondary" onClick={() => setDelBranchId('')}>
                            {t(lang, 'cancel')}
                          </button>
                        </>
                      ) : (
                        <button className="btn-remove action-delete-btn" onClick={() => setDelBranchId(b.id)}>
                          {'🗑️'}
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {brListError && <div className="error-box">{brListError}</div>}
          {brListMsg && <div className="success-box">{brListMsg}</div>}
          {brFormOpen ? (
            <form onSubmit={saveBranchForm} style={{ marginTop: 16 }}>
              <h3 style={{ marginTop: 0 }}>
                {editingBranch
                  ? `${'✏️'} — ${editingBranch.name}`
                  : `➕ ${t(lang, 'addBranch')}`}
              </h3>
              <div className="form-grid">
                <div className="field">
                  <label>{t(lang, 'branchName')} *</label>
                  <input value={brName} onChange={(e) => setBrName(e.target.value)} required />
                </div>
                <div className="field">
                  <label>{t(lang, 'phone')}</label>
                  <input
                    value={brPhone}
                    onChange={(e) => setBrPhone(e.target.value)}
                    maxLength={10}
                    inputMode="numeric"
                  />
                </div>
                <div className="field">
                  <label>{t(lang, 'address')}</label>
                  <input value={brAddress} onChange={(e) => setBrAddress(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn-save" type="submit">
                  {t(lang, 'save')}
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={() => {
                    setBrFormOpen(false);
                    setEditingBranch(null);
                  }}
                >
                  {t(lang, 'cancel')}
                </button>
              </div>
            </form>
          ) : (
            <button className="btn-save" style={{ marginTop: 12 }} onClick={() => openBranchForm(null)}>
              ➕ {t(lang, 'addBranch')}
            </button>
          )}
        </div>
      )}

      {(!section || section === 'users') && isAdmin && (
        <div className="panel">
          <h3>👥 {t(lang, 'users')}</h3>
          <p className="muted" style={{ fontSize: 14, marginTop: -6 }}>
            {t(lang, 'passwordResetNote')}
          </p>
          <h3 style={{ marginTop: 20 }}>➕ {t(lang, 'addUser')}</h3>
          <form onSubmit={addUser}>
            <div className="form-grid">
              <div className="field">
                <label>{t(lang, 'fullName')} *</label>
                <input value={nuName} onChange={(e) => setNuName(e.target.value)} required />
              </div>
              <div className="field">
                <label>{t(lang, 'username')} *</label>
                <input value={nuUsername} onChange={(e) => setNuUsername(e.target.value)} required />
              </div>
              <div className="field">
                <label>{t(lang, 'password')} *</label>
                <input
                  type={showPw ? 'text' : 'password'}
                  value={nuPassword}
                  onChange={(e) => setNuPassword(e.target.value)}
                  required
                />
                <label className="show-pw">
                  <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />{' '}
                  {t(lang, 'showPassword')}
                </label>
              </div>
              <div className="field">
                <label>{t(lang, 'role')}</label>
                <select
                  className="field-select"
                  value={nuRole}
                  onChange={(e) => setNuRole(e.target.value)}
                >
                  <option value="cashier">{t(lang, 'roleCashier')}</option>
                  <option value="pharmacist">{t(lang, 'rolePharmacist')}</option>
                  <option value="admin">{t(lang, 'roleAdmin')}</option>
                </select>
              </div>
              {isMainAdmin && branches.length > 1 && (
                <div className="field">
                  <label>{t(lang, 'branchCol')}</label>
                  <select
                    className="field-select"
                    value={nuBranch || (branch ? branch.id : '')}
                    onChange={(e) => setNuBranch(e.target.value)}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {usError && <div className="error-box">{usError}</div>}
            {usMsg && <div className="success-box">{usMsg}</div>}
            <button className="btn-save" type="submit">
              {t(lang, 'addUser')}
            </button>
          </form>
          <div className="table-scroll rows-3" style={{ border: '1px solid #cbd5e1', borderRadius: 10 }}>
          <table>
            <thead>
              <tr>
                <th>{t(lang, 'fullName')}</th>
                <th>{t(lang, 'username')}</th>
                <th>{t(lang, 'role')}</th>
                {branches.length > 1 && <th>{t(lang, 'branchCol')}</th>}
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.full_name}</td>
                  <td>{u.username}</td>
                  <td>{roleLabel(u.role)}</td>
                  {branches.length > 1 && <td>{u.branch_name || '—'}</td>}
                  <td>
                    <span className={`badge ${u.is_active ? 'warning' : 'expired'}`}>
                      {u.is_active ? t(lang, 'active') : t(lang, 'inactive')}
                    </span>
                  </td>
                  <td>
                    {u.id !== user.id && (
                      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button className="btn-secondary" onClick={() => toggleActive(u)}>
                          {u.is_active ? t(lang, 'deactivate') : t(lang, 'activate')}
                        </button>
                        <button
                          className="btn-secondary"
                          onClick={() => {
                            setUsMsg('');
                            setUsError('');
                            setResetUser(u);
                            setResetPw('');
                            setResetPw2('');
                          }}
                        >
                          🔑 {t(lang, 'resetPassword')}
                        </button>
                        {delUserId === u.id ? (
                          <>
                            <span style={{ fontSize: 13, alignSelf: 'center' }}>
                              {t(lang, 'confirmDeleteIt')}
                            </span>
                            <button className="btn-remove action-delete-btn armed" onClick={() => deleteUser(u)}>
                              {'🗑️'}
                            </button>
                            <button className="btn-secondary" onClick={() => setDelUserId('')}>
                              {t(lang, 'cancel')}
                            </button>
                          </>
                        ) : (
                          <button className="btn-remove action-delete-btn" onClick={() => setDelUserId(u.id)}>
                            {'🗑️'}
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          {resetUser && (
            <form onSubmit={submitResetPassword} style={{ marginTop: 16 }}>
              <h3 style={{ marginTop: 0 }}>
                🔑 {t(lang, 'resetPassword')} — {resetUser.full_name} ({resetUser.username})
              </h3>
              <div className="form-grid">
                <div className="field">
                  <label>{t(lang, 'newPassword')} *</label>
                  <input
                    type={resetShowPw ? 'text' : 'password'}
                    value={resetPw}
                    onChange={(e) => setResetPw(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>{t(lang, 'confirmPassword')} *</label>
                  <input
                    type={resetShowPw ? 'text' : 'password'}
                    value={resetPw2}
                    onChange={(e) => setResetPw2(e.target.value)}
                    required
                  />
                </div>
              </div>
              <label className="show-pw">
                <input
                  type="checkbox"
                  checked={resetShowPw}
                  onChange={(e) => setResetShowPw(e.target.checked)}
                />{' '}
                {t(lang, 'showPassword')}
              </label>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button className="btn-save" type="submit" disabled={resetBusy}>
                  {resetBusy ? t(lang, 'loading') : t(lang, 'resetPassword')}
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  onClick={() => setResetUser(null)}
                >
                  {t(lang, 'cancel')}
                </button>
              </div>
            </form>
          )}

        </div>
      )}

      {(!section || section === 'audit') && isAdmin && (
        <div className="panel">
          <h3>📜 {t(lang, 'auditSection')}</h3>
          <p className="muted" style={{ fontSize: 15 }}>
            {t(lang, 'auditLogDesc')}
          </p>
          <div className="form-grid">
            <div className="field">
              <label>{t(lang, 'auditUser')}</label>
              <select
                className="field-select"
                value={auditUser}
                onChange={(e) => setAuditUser(e.target.value)}
              >
                <option value="">{t(lang, 'allFilter')}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.username})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{t(lang, 'auditAction')}</label>
              <select
                className="field-select"
                value={auditAction}
                onChange={(e) => setAuditAction(e.target.value)}
              >
                <option value="">{t(lang, 'allFilter')}</option>
                {auditActions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>{t(lang, 'fromDate')}</label>
              <input type="date" value={auditFrom} onChange={(e) => setAuditFrom(e.target.value)} />
            </div>
            <div className="field">
              <label>{t(lang, 'toDate')}</label>
              <input type="date" value={auditTo} onChange={(e) => setAuditTo(e.target.value)} />
            </div>
          </div>
          {auditError && <div className="error-box">{auditError}</div>}
          {auditEntries.length === 0 ? (
            <p className="muted">{auditBusy ? t(lang, 'loading') : t(lang, 'noAuditEntries')}</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t(lang, 'auditTime')}</th>
                    <th>{t(lang, 'auditUser')}</th>
                    {branches.length > 1 && <th>{t(lang, 'branchCol')}</th>}
                    <th>{t(lang, 'auditAction')}</th>
                    <th>{t(lang, 'auditDetails')}</th>
                  </tr>
                </thead>
                <tbody>
                  {auditEntries.map((e) => (
                    <tr key={e.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {/* created_at is stored as Kabul wall-clock time: show
                            it as stored instead of re-interpreting it in the
                            browser's own timezone. */}
                        {String(e.created_at).slice(0, 19).replace('T', ' ')}
                      </td>
                      <td>{e.full_name || e.username || '—'}</td>
                      {branches.length > 1 && <td>{e.branch_name || '—'}</td>}
                      <td dir="ltr" style={{ textAlign: 'left' }}>{e.action}</td>
                      <td>{auditSummary(e.details)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {auditEntries.length > 0 && auditEntries.length < auditTotal && (
            <button
              className="btn-secondary"
              style={{ marginTop: 10 }}
              onClick={() => loadAudit(auditEntries.length, true)}
              disabled={auditBusy}
            >
              {auditBusy ? t(lang, 'loading') : t(lang, 'auditMore')}
            </button>
          )}
        </div>
      )}
    </>
  );
}
