import { PHONE_RULES, DATE_FORMATS, PAYMENT_MODES, AUTO_DETECT, FIELD_TYPES, PAYMENT_MODES as PM } from './config.js';

// ── CSV Parser ─────────────────────────────────────────────────────────────
export function parseCSV(text) {
  const lines = [];
  let cur = '', inQ = false, row = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (c === '"') { if (inQ && n === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (c === ',' && !inQ) { row.push(cur.trim()); cur = ''; }
    else if ((c === '\n' || (c === '\r' && n === '\n')) && !inQ) {
      if (c === '\r') i++;
      row.push(cur.trim()); cur = ''; lines.push(row); row = [];
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur.trim()); lines.push(row); }
  return lines.filter(r => r.some(c => c !== ''));
}

export function rowsToObjects(rows) {
  if (!rows.length) return { headers: [], data: [] };
  const headers = rows[0];
  const data = rows.slice(1).map((r, i) => {
    const obj = { __rowNum: i + 2 };
    headers.forEach((h, j) => { obj[h] = r[j] ?? ''; });
    return obj;
  });
  return { headers, data };
}

// ── Auto-detect columns ───────────────────────────────────────────────────
export function detectColumns(headers) {
  const map = {};
  headers.forEach(h => {
    const hl = h.toLowerCase().replace(/[^a-z0-9]/g, '_');
    for (const [type, keys] of Object.entries(AUTO_DETECT)) {
      if (!map[h] && keys.some(k => hl.includes(k))) map[h] = type;
    }
    if (!map[h]) map[h] = 'ignore';
  });
  return map;
}

// ── Validators ────────────────────────────────────────────────────────────
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validatePhone(val, countryCode, rules) {
  if (!val) return { ok: false, msg: 'Phone number is empty' };
  const digits = val.replace(/[\s\-\+\(\)]/g, '');
  if (!/^\d+$/.test(digits)) return { ok: false, msg: 'Phone contains non-numeric characters' };
  const rule = rules.find(r => r.code === countryCode);
  if (!rule) return { ok: true };
  if (digits.length < rule.minLen || digits.length > rule.maxLen)
    return { ok: false, msg: `${rule.country} phone must be ${rule.minLen === rule.maxLen ? rule.minLen : rule.minLen + '-' + rule.maxLen} digits (got ${digits.length})` };
  if (rule.prefixes.length && !rule.prefixes.some(p => digits.startsWith(p)))
    return { ok: false, msg: `${rule.country} phone must start with ${rule.prefixes.join('/')}` };
  return { ok: true };
}

export function validateDate(val, enabledFormats) {
  if (!val) return { ok: false, msg: 'Date is empty' };
  const v = val.trim();
  const fmts = DATE_FORMATS.filter(f => enabledFormats.includes(f.label));
  if (fmts.length === 0) return { ok: true };
  if (!fmts.some(f => f.regex.test(v))) return { ok: false, msg: `Date "${v}" does not match any enabled format` };
  const d = new Date(v);
  if (isNaN(d.getTime())) return { ok: false, msg: `Date "${v}" is not a valid calendar date` };
  return { ok: true };
}

export function validateEmail(val) {
  if (!val) return { ok: false, msg: 'Email is empty' };
  return emailRe.test(val.trim()) ? { ok: true } : { ok: false, msg: `Invalid email: ${val}` };
}

export function validateAmount(val) {
  if (val === '' || val == null) return { ok: false, msg: 'Amount is empty' };
  const n = Number(String(val).replace(/,/g, ''));
  if (isNaN(n)) return { ok: false, msg: `Amount "${val}" is not numeric` };
  if (n < 0) return { ok: false, msg: `Amount cannot be negative (${val})` };
  return { ok: true };
}

export function validatePaymentMode(val, allowed) {
  if (!val) return { ok: false, msg: 'Payment mode is empty' };
  const up = val.trim().toUpperCase();
  return allowed.map(a => a.toUpperCase()).includes(up)
    ? { ok: true }
    : { ok: false, msg: `Unknown payment mode: "${val}". Allowed: ${allowed.join(', ')}` };
}

export function validateQuantity(val) {
  if (val === '' || val == null) return { ok: false, msg: 'Quantity is empty' };
  const n = Number(val);
  if (isNaN(n) || !Number.isInteger(n)) return { ok: false, msg: `Quantity "${val}" must be an integer` };
  if (n <= 0) return { ok: false, msg: `Quantity must be > 0 (got ${val})` };
  return { ok: true };
}

// ── Validation Engine ─────────────────────────────────────────────────────
export function validateDataset(data, headers, colMap, config) {
  const { phoneRules, enabledDateFormats, paymentModes, requiredFields, chunkSize } = config;
  const valid = [], invalid = [], allErrors = [];
  const seenOrderIds = new Map();

  // Find columns by type
  const byType = t => headers.filter(h => colMap[h] === t);
  const phoneCols   = byType('phone');
  const ccCols      = byType('country_code');
  const dateCols    = byType('date');
  const emailCols   = byType('email');
  const amtCols     = byType('amount');
  const pmCols      = byType('payment_mode');
  const qCols       = byType('quantity');
  const orderIdCols = byType('order_id');

  data.forEach(row => {
    const rowErrors = [];
    const rn = row.__rowNum;

    // Required fields
    requiredFields.forEach(f => {
      if (!row[f] || String(row[f]).trim() === '')
        rowErrors.push({ col: f, val: row[f], msg: `Required field "${f}" is empty`, sev: 'error' });
    });

    // Phone
    phoneCols.forEach(col => {
      const cc = ccCols.length ? (row[ccCols[0]] || '').toUpperCase() : '';
      const r = validatePhone(row[col], cc, phoneRules);
      if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'error' });
    });

    // Date
    dateCols.forEach(col => {
      const r = validateDate(row[col], enabledDateFormats);
      if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'warning' });
    });

    // Email
    emailCols.forEach(col => {
      if (row[col]) {
        const r = validateEmail(row[col]);
        if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'error' });
      }
    });

    // Amount
    amtCols.forEach(col => {
      const r = validateAmount(row[col]);
      if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'error' });
    });

    // Payment mode
    pmCols.forEach(col => {
      if (row[col]) {
        const r = validatePaymentMode(row[col], paymentModes);
        if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'warning' });
      }
    });

    // Quantity
    qCols.forEach(col => {
      if (row[col] !== '') {
        const r = validateQuantity(row[col]);
        if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'warning' });
      }
    });

    // Duplicate order ID
    orderIdCols.forEach(col => {
      const id = String(row[col] || '').trim();
      if (id) {
        if (seenOrderIds.has(id))
          rowErrors.push({ col, val: id, msg: `Duplicate Order ID (first seen row ${seenOrderIds.get(id)})`, sev: 'error' });
        else seenOrderIds.set(id, rn);
      }
    });

    const hasError = rowErrors.some(e => e.sev === 'error');
    (hasError ? invalid : valid).push(row);
    rowErrors.forEach(e => allErrors.push({ row: rn, ...e }));
  });

  return { valid, invalid, allErrors, total: data.length };
}

// ── CSV Serializer ─────────────────────────────────────────────────────────
export function toCSV(rows, headers) {
  const esc = v => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(',')];
  rows.forEach(r => lines.push(headers.map(h => esc(r[h])).join(',')));
  return lines.join('\n');
}

export function toErrorCSV(errors) {
  const headers = ['Row', 'Column', 'Value', 'Issue', 'Severity'];
  const lines = [headers.join(',')];
  errors.forEach(e => lines.push([e.row, e.col, `"${String(e.val ?? '').replace(/"/g,'""')}"`, `"${e.msg.replace(/"/g,'""')}"`, e.sev].join(',')));
  return lines.join('\n');
}

// ── Chunker ───────────────────────────────────────────────────────────────
export function chunkRows(rows, size) {
  const chunks = [];
  for (let i = 0; i < rows.length; i += size) chunks.push(rows.slice(i, i + size));
  return chunks;
}

// ── Download helper ────────────────────────────────────────────────────────
export function downloadBlob(content, filename, mime = 'text/csv;charset=utf-8;') {
  const blob = new Blob(['\uFEFF' + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
