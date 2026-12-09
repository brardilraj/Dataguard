import { PHONE_RULES, DATE_FORMATS, PAYMENT_MODES, AUTO_DETECT, FIELD_TYPES } from './config.js';
import { parseCSV, rowsToObjects, detectColumns, validateDataset, toCSV, toErrorCSV, chunkRows, downloadBlob } from './engine.js';

// ── State ─────────────────────────────────────────────────────────────────
const state = {
  rawText: '', headers: [], data: [], colMap: {},
  phoneRules: PHONE_RULES.map(r => ({ ...r })),
  enabledDateFormats: DATE_FORMATS.map(f => f.label),
  paymentModes: [...PAYMENT_MODES],
  requiredFields: [],
  chunkSize: 10000,
  results: null,
};

// ── Helpers ───────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString();

function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = type === 'success'
    ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>${msg}`
    : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>${msg}`;
  $('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function goTo(step) {
  document.querySelectorAll('.step-panel').forEach((p, i) => {
    p.hidden = (i + 1) !== step;
    p.classList.toggle('active', (i + 1) === step);
  });
  document.querySelectorAll('.step').forEach((s, i) => {
    const n = i / 2 + 1;
    if (!Number.isInteger(n)) return;
    s.classList.toggle('active', n === step);
    s.classList.toggle('done', n < step);
  });
}

// ── STEP 1: Upload ─────────────────────────────────────────────────────────
const zone = $('uploadZone');
const fileInput = $('fileInput');

zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('drag-over'); handleFile(e.dataTransfer.files[0]); });
fileInput.addEventListener('change', e => handleFile(e.target.files[0]));
zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); });

$('clearFile').addEventListener('click', () => {
  state.rawText = ''; state.headers = []; state.data = [];
  $('filePreview').style.display = 'none';
  $('goToConfigure').disabled = true;
  fileInput.value = '';
  $('globalStatus').querySelector('.status-text').textContent = 'Ready';
});

function handleFile(file) {
  if (!file) return;
  if (!file.name.endsWith('.csv')) { toast('Please upload a CSV file', 'error'); return; }
  if (file.size > 200 * 1024 * 1024) { toast('File exceeds 200MB limit', 'error'); return; }
  const reader = new FileReader();
  reader.onload = e => {
    state.rawText = e.target.result;
    const rows = parseCSV(state.rawText);
    const { headers, data } = rowsToObjects(rows);
    state.headers = headers; state.data = data;
    state.colMap = detectColumns(headers);
    $('fileName').textContent = file.name;
    $('fileSize').textContent = `${(file.size / 1024).toFixed(1)} KB  ·  ${fmt(data.length)} rows  ·  ${headers.length} columns`;
    $('parseStats').innerHTML = `
      <div class="parse-stat"><strong>${fmt(data.length)}</strong> rows</div>
      <div class="parse-stat"><strong>${headers.length}</strong> columns</div>
      <div class="parse-stat"><strong>${file.name}</strong></div>
    `;
    $('filePreview').style.display = '';
    $('goToConfigure').disabled = false;
    $('globalStatus').querySelector('.status-text').textContent = 'File loaded';
    toast(`Loaded ${fmt(data.length)} rows from ${file.name}`);
  };
  reader.readAsText(file, 'utf-8');
}

$('goToConfigure').addEventListener('click', () => { buildConfigUI(); goTo(2); });

// ── STEP 2: Configure ──────────────────────────────────────────────────────
function buildConfigUI() {
  buildMappingGrid();
  buildPhoneRulesTable();
  buildDateFormats();
  buildPaymentTags();
  buildRequiredFields();
}

function buildMappingGrid() {
  const grid = $('mappingGrid');
  grid.innerHTML = '';
  state.headers.forEach(h => {
    const row = document.createElement('div');
    row.className = 'mapping-row';
    const sel = document.createElement('select');
    sel.className = 'mapping-select';
    FIELD_TYPES.forEach(t => {
      const o = document.createElement('option');
      o.value = t; o.textContent = t.replace(/_/g, ' ');
      if (state.colMap[h] === t) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => { state.colMap[h] = sel.value; buildRequiredFields(); });
    row.innerHTML = `<div class="mapping-col-name">${h}</div><div class="mapping-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg></div>`;
    row.appendChild(sel);
    grid.appendChild(row);
  });
}

function buildPhoneRulesTable() {
  renderPhoneRules();
  $('addPhoneRule').addEventListener('click', () => {
    state.phoneRules.push({ country: 'New Country', code: 'XX', minLen: 10, maxLen: 10, prefixes: [] });
    renderPhoneRules();
  });
}

function renderPhoneRules() {
  const tbody = $('phoneRulesBody');
  tbody.innerHTML = '';
  state.phoneRules.forEach((rule, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input value="${rule.country}" data-i="${i}" data-f="country" /></td>
      <td><input value="${rule.code}" data-i="${i}" data-f="code" style="width:50px" /></td>
      <td><input value="${rule.minLen}-${rule.maxLen}" data-i="${i}" data-f="len" style="width:60px" placeholder="8 or 8-10" /></td>
      <td><input value="${rule.prefixes.join(',')}" data-i="${i}" data-f="prefixes" placeholder="8,9" /></td>
      <td><button class="btn-icon danger del-rule" data-i="${i}" aria-label="Delete rule"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button></td>`;
    tbody.appendChild(tr);
  });
  tbody.querySelectorAll('input').forEach(inp => {
    inp.addEventListener('input', () => {
      const i = +inp.dataset.i, f = inp.dataset.f, v = inp.value;
      if (f === 'country') state.phoneRules[i].country = v;
      else if (f === 'code') state.phoneRules[i].code = v.toUpperCase();
      else if (f === 'prefixes') state.phoneRules[i].prefixes = v ? v.split(',').map(s=>s.trim()) : [];
      else if (f === 'len') {
        const p = v.split('-');
        state.phoneRules[i].minLen = parseInt(p[0]) || 0;
        state.phoneRules[i].maxLen = parseInt(p[1] || p[0]) || 0;
      }
    });
  });
  tbody.querySelectorAll('.del-rule').forEach(btn => {
    btn.addEventListener('click', () => { state.phoneRules.splice(+btn.dataset.i, 1); renderPhoneRules(); });
  });
}

function buildDateFormats() {
  const list = $('dateFormatList');
  list.innerHTML = '';
  DATE_FORMATS.forEach(f => {
    const label = document.createElement('label');
    label.className = 'checkbox-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = state.enabledDateFormats.includes(f.label);
    cb.addEventListener('change', () => {
      if (cb.checked) state.enabledDateFormats.push(f.label);
      else state.enabledDateFormats = state.enabledDateFormats.filter(x => x !== f.label);
    });
    label.appendChild(cb);
    label.appendChild(document.createTextNode(f.label));
    list.appendChild(label);
  });
}

function buildPaymentTags() {
  renderPaymentTags();
  const input = $('newPaymentMode');
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && input.value.trim()) {
      const v = input.value.trim().toUpperCase();
      if (!state.paymentModes.includes(v)) state.paymentModes.push(v);
      input.value = ''; renderPaymentTags();
    }
  });
}

function renderPaymentTags() {
  const list = $('paymentTagList');
  list.innerHTML = '';
  state.paymentModes.forEach(m => {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.innerHTML = `${m}<span class="tag-remove" data-m="${m}" aria-label="Remove ${m}">×</span>`;
    tag.querySelector('.tag-remove').addEventListener('click', () => {
      state.paymentModes = state.paymentModes.filter(x => x !== m); renderPaymentTags();
    });
    list.appendChild(tag);
  });
}

function buildRequiredFields() {
  const list = $('requiredFieldsList');
  list.innerHTML = '';
  state.headers.filter(h => state.colMap[h] !== 'ignore').forEach(h => {
    const label = document.createElement('label');
    label.className = 'checkbox-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = state.requiredFields.includes(h);
    cb.addEventListener('change', () => {
      if (cb.checked) state.requiredFields.push(h);
      else state.requiredFields = state.requiredFields.filter(x => x !== h);
    });
    label.appendChild(cb);
    label.appendChild(document.createTextNode(h));
    list.appendChild(label);
  });
}

const chunkSlider = $('chunkSize');
chunkSlider.addEventListener('input', () => {
  state.chunkSize = +chunkSlider.value;
  $('chunkSizeVal').textContent = (+chunkSlider.value).toLocaleString();
});

$('backToUpload').addEventListener('click', () => goTo(1));
$('startValidation').addEventListener('click', runValidation);

// ── STEP 3: Validate ────────────────────────────────────────────────────────
let errorPage = 0, errorFilter = 'all', errorSearch = '';
const PAGE_SIZE = 50;

async function runValidation() {
  goTo(3);
  $('progressWrap').style.display = '';
  $('errorTableCard').style.display = 'none';
  $('validateFooter').style.display = 'none';
  $('globalStatus').querySelector('.status-text').textContent = 'Validating…';

  // Simulate async progress for UX
  const total = state.data.length;
  let done = 0;
  const updateProgress = (n) => {
    const pct = Math.round((n / total) * 100);
    $('progressFill').style.width = pct + '%';
    $('progressPct').textContent = pct + '%';
    $('progressLabel').textContent = `Processing row ${fmt(n)} of ${fmt(total)}…`;
    $('progressBar').setAttribute('aria-valuenow', pct);
  };

  // Process in chunks for UI responsiveness
  const BATCH = 2000;
  const validRows = [], invalidRows = [], allErrors = [];
  const seenOrderIds = new Map();

  const headers = state.headers;
  const byType = t => headers.filter(h => state.colMap[h] === t);
  const phoneCols = byType('phone'), ccCols = byType('country_code'),
    dateCols = byType('date'), emailCols = byType('email'),
    amtCols = byType('amount'), pmCols = byType('payment_mode'),
    qCols = byType('quantity'), orderIdCols = byType('order_id');

  const { validatePhone, validateDate, validateEmail, validateAmount, validatePaymentMode, validateQuantity } = await import('./engine.js');

  for (let start = 0; start < state.data.length; start += BATCH) {
    const batch = state.data.slice(start, start + BATCH);
    batch.forEach(row => {
      const rowErrors = [];
      const rn = row.__rowNum;
      state.requiredFields.forEach(f => {
        if (!row[f] || String(row[f]).trim() === '')
          rowErrors.push({ col: f, val: row[f], msg: `Required field "${f}" is empty`, sev: 'error' });
      });
      phoneCols.forEach(col => {
        const cc = ccCols.length ? (row[ccCols[0]] || '').toUpperCase() : '';
        const r = validatePhone(row[col], cc, state.phoneRules);
        if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'error' });
      });
      dateCols.forEach(col => {
        const r = validateDate(row[col], state.enabledDateFormats);
        if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'warning' });
      });
      emailCols.forEach(col => {
        if (row[col]) { const r = validateEmail(row[col]); if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'error' }); }
      });
      amtCols.forEach(col => {
        const r = validateAmount(row[col]); if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'error' });
      });
      pmCols.forEach(col => {
        if (row[col]) { const r = validatePaymentMode(row[col], state.paymentModes); if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'warning' }); }
      });
      qCols.forEach(col => {
        if (row[col] !== '') { const r = validateQuantity(row[col]); if (!r.ok) rowErrors.push({ col, val: row[col], msg: r.msg, sev: 'warning' }); }
      });
      orderIdCols.forEach(col => {
        const id = String(row[col] || '').trim();
        if (id) {
          if (seenOrderIds.has(id)) rowErrors.push({ col, val: id, msg: `Duplicate Order ID (first seen row ${seenOrderIds.get(id)})`, sev: 'error' });
          else seenOrderIds.set(id, rn);
        }
      });
      const hasError = rowErrors.some(e => e.sev === 'error');
      (hasError ? invalidRows : validRows).push(row);
      rowErrors.forEach(e => allErrors.push({ row: rn, ...e }));
      done++;
    });
    updateProgress(done);
    await new Promise(r => setTimeout(r, 0));
  }

  state.results = { valid: validRows, invalid: invalidRows, allErrors, total: state.data.length };

  // Update stats
  $('statValid').textContent = fmt(validRows.length);
  $('statErrors').textContent = fmt(invalidRows.length);
  $('statWarnings').textContent = fmt(allErrors.filter(e => e.sev === 'warning').length);
  $('statTotal').textContent = fmt(state.data.length);

  $('progressWrap').style.display = 'none';
  $('errorTableCard').style.display = '';
  $('validateFooter').style.display = '';
  $('globalStatus').querySelector('.status-text').textContent = 'Validation complete';

  errorPage = 0; errorFilter = 'all'; errorSearch = '';
  renderErrorTable();
  toast(`Validation complete: ${fmt(validRows.length)} valid, ${fmt(invalidRows.length)} errors`);
}

function renderErrorTable() {
  const { allErrors } = state.results;
  let filtered = allErrors;
  if (errorFilter !== 'all') filtered = filtered.filter(e => e.sev === errorFilter);
  if (errorSearch) {
    const q = errorSearch.toLowerCase();
    filtered = filtered.filter(e => String(e.row).includes(q) || e.col.toLowerCase().includes(q) || String(e.val).toLowerCase().includes(q) || e.msg.toLowerCase().includes(q));
  }
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const page = filtered.slice(errorPage * PAGE_SIZE, (errorPage + 1) * PAGE_SIZE);
  const tbody = $('errorTableBody');
  tbody.innerHTML = '';
  page.forEach(e => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td class="row-num">${e.row}</td><td>${e.col}</td><td class="val">${String(e.val ?? '').substring(0, 40)}</td><td>${e.msg}</td><td><span class="badge ${e.sev}">${e.sev}</span></td>`;
    tbody.appendChild(tr);
  });
  $('tableCount').textContent = `${fmt(filtered.length)} issue${filtered.length !== 1 ? 's' : ''}`;
  // Pagination
  const pg = $('pagination');
  pg.innerHTML = '';
  for (let i = 0; i < Math.min(totalPages, 10); i++) {
    const btn = document.createElement('button');
    btn.className = 'page-btn' + (i === errorPage ? ' active' : '');
    btn.textContent = i + 1;
    btn.addEventListener('click', () => { errorPage = i; renderErrorTable(); });
    pg.appendChild(btn);
  }
}

document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    errorFilter = btn.dataset.filter; errorPage = 0; renderErrorTable();
  });
});

$('errorSearch').addEventListener('input', e => { errorSearch = e.target.value; errorPage = 0; renderErrorTable(); });
$('backToConfigure').addEventListener('click', () => goTo(2));
$('goToDownload').addEventListener('click', () => { buildDownloadUI(); goTo(4); });

// ── STEP 4: Download ───────────────────────────────────────────────────────
function buildDownloadUI() {
  const { valid, invalid, allErrors, total } = state.results;
  const chunks = chunkRows(valid, state.chunkSize);
  $('chunkInfo').textContent = chunks.length > 1 ? `Will be split into ${chunks.length} files of max ${fmt(state.chunkSize)} rows` : `${fmt(valid.length)} rows in 1 file`;
  $('downloadErrors').disabled = allErrors.length === 0;

  // Summary
  const sg = $('summaryGrid');
  const items = [
    ['Total Rows', fmt(total)],
    ['Valid Rows', fmt(valid.length)],
    ['Invalid Rows', fmt(invalid.length)],
    ['Errors', fmt(allErrors.filter(e=>e.sev==='error').length)],
    ['Warnings', fmt(allErrors.filter(e=>e.sev==='warning').length)],
    ['Output Chunks', chunks.length],
  ];
  sg.innerHTML = items.map(([l,v]) => `<div class="summary-item"><div class="s-label">${l}</div><div class="s-value">${v}</div></div>`).join('');
}

$('downloadCleaned').addEventListener('click', async () => {
  const { valid } = state.results;
  if (!valid.length) { toast('No valid rows to download', 'error'); return; }
  const chunks = chunkRows(valid, state.chunkSize);
  const { toCSV, downloadBlob } = await import('./engine.js');
  chunks.forEach((chunk, i) => {
    const name = chunks.length === 1 ? 'cleaned_data.csv' : `cleaned_chunk_${String(i+1).padStart(3,'0')}.csv`;
    setTimeout(() => downloadBlob(toCSV(chunk, state.headers), name), i * 400);
  });
  toast(`Downloading ${chunks.length} file${chunks.length > 1 ? 's' : ''}…`);
});

$('downloadErrors').addEventListener('click', async () => {
  const { toErrorCSV, downloadBlob } = await import('./engine.js');
  downloadBlob(toErrorCSV(state.results.allErrors), 'error_report.csv');
  toast('Error report downloaded');
});

$('downloadFull').addEventListener('click', async () => {
  const { toCSV: tC, downloadBlob: dB } = await import('./engine.js');
  const h = [...state.headers, '_validation_status'];
  const validSet = new Set(state.results.valid.map(r => r.__rowNum));
  const rows = state.data.map(r => ({ ...r, _validation_status: validSet.has(r.__rowNum) ? 'valid' : 'error' }));
  dB(tC(rows, h), 'full_data_with_status.csv');
  toast('Full dataset downloaded');
});

$('startOver').addEventListener('click', () => {
  state.rawText = ''; state.headers = []; state.data = []; state.results = null;
  state.colMap = {}; state.requiredFields = [];
  state.phoneRules = PHONE_RULES.map(r => ({ ...r }));
  state.enabledDateFormats = DATE_FORMATS.map(f => f.label);
  state.paymentModes = [...PAYMENT_MODES];
  state.chunkSize = 10000;
  $('filePreview').style.display = 'none';
  $('goToConfigure').disabled = true;
  $('fileInput').value = '';
  $('globalStatus').querySelector('.status-text').textContent = 'Ready';
  goTo(1);
});

// ── Theme toggle ──────────────────────────────────────────────────────────
$('themeToggle').addEventListener('click', () => {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
  $('iconSun').style.display = isDark ? 'none' : '';
  $('iconMoon').style.display = isDark ? '' : 'none';
});
