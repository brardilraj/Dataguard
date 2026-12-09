'use client';

import { useState, useRef, useCallback } from 'react';
import Papa from 'papaparse';
import {
  Upload, Play, Download, FileText, AlertTriangle,
  CheckCircle, XCircle, ChevronDown, Settings, Sparkles,
  RefreshCw, Filter, Table, BarChart3, Info
} from 'lucide-react';
import { validateRow, detectColumns, DEFAULT_RULES, type RowResult, type ValidationRule } from './lib/validator';
import { rowsToCSV, splitIntoChunks, downloadCSV, generateSummaryReport } from './lib/chunker';

// ── Types ──
type Tab = 'results' | 'stats' | 'download';
type FilterType = 'all' | 'valid' | 'invalid' | 'warn';

// ── Sample data ──
const SAMPLE_CSV = `order_id,customer_name,email,phone,country_code,product_name,category,quantity,amount,payment_mode,order_date,delivery_date
ORD-001,Dilraj Brar,dilraj@gmail.com,9876543210,IN,Laptop Stand,Electronics,2,2400,upi,2025-02-01,2025-02-05
ORD-002,Priya Singh,priya@yahoo.com,9876542,IN,Notebook,Stationery,10,150,card,2025-02-01,2025-02-03
ORD-003,Lee Xin,leexin@gmail.com,87654321,SG,Pen Drive,Electronics,3,1500,netbanking,2025-02-03,
ORD-004,Mark Brown,mark@brown.co,07911123456,GB,Headset,Electronics,1,3500,card,2025-02-04,2025-02-10
ORD-005,Ana Costa,ana@costa.br,,BR,Chair,Furniture,1,bad-amount,cash,32-13-2025,2025-02-12
ORD-006,Vikram S,vikram@s.in,8123456789,IN,Laptop Stand,Electronics,1,1200,upi,2025-02-06,2025-02-15
ORD-001,Dilraj Brar,dilraj@gmail.com,9876543210,IN,Laptop Stand,Electronics,2,2400,upi,2025-02-01,2025-02-05
ORD-007,Hana Tanaka,hana@t.jp,1234567890,IN,Desk Lamp,Furniture,2,3000,wallet,2025-02-08,2025-02-12
ORD-008,Preethi V,preethi@v.com,9876543219,IN,Mousepad,Accessories,5,1750,cod,2025-02-09,2025-02-13
ORD-009,David Kim,david@k.us,5551234567,US,Monitor Arm,Electronics,1,4500,stripe,02/10/2025,02/15/2025
ORD-010,,empty@name.com,9988001122,IN,Notebook,Stationery,20,,online,2025-02-11,2025-02-14
ORD-011,Omar Sheikh,omar@sh.ae,501234567,AE,Smart Watch,Electronics,1,12000,BITCOIN,2025-02-12,2025-02-20
ORD-012,Jessica Moore,jessica@moore.com,0412345678,AU,USB Hub,Accessories,3,1500,paypal,2025-02-13,2025-02-18
ORD-013,Rohan Mehta,rohan@gmail.com,invalid-phone,IN,Stylus,Electronics,1,800,debit,2025-02-14,2025-02-19
ORD-014,Sara Khan,sara@,9123456789,IN,Keyboard,Electronics,2,3200,upi,2025-02-15,2025-02-20`;

export default function Home() {
  // State
  const [parsedData, setParsedData] = useState<{ data: Record<string, string>[]; fields: string[] } | null>(null);
  const [results, setResults] = useState<RowResult[]>([]);
  const [isValidating, setIsValidating] = useState(false);
  const [isAIRunning, setIsAIRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('results');
  const [filter, setFilter] = useState<FilterType>('all');
  const [chunkSize, setChunkSize] = useState(500);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [rules, setRules] = useState<ValidationRule>(DEFAULT_RULES);
  const [showSettings, setShowSettings] = useState(false);
  const [aiInsights, setAiInsights] = useState<Record<number, string>>({});
  const [aiError, setAiError] = useState('');
  const [logs, setLogs] = useState<Array<{ type: 'ok' | 'err' | 'warn' | 'info'; msg: string }>>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const seenIdsRef = useRef(new Set<string>());
  const logRef = useRef<HTMLDivElement>(null);

  const addLog = useCallback((msg: string, type: 'ok' | 'err' | 'warn' | 'info' = 'info') => {
    setLogs(prev => [...prev.slice(-50), { type, msg }]);
    setTimeout(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight; }, 10);
  }, []);

  // ── File handling ──
  const parseFile = (file: File) => {
    if (!file.name.endsWith('.csv')) { addLog('Only CSV files are supported', 'err'); return; }
    setFileName(file.name);
    setResults([]);
    setAiInsights({});
    setLogs([]);
    addLog(`Parsing ${file.name}...`, 'info');
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (res) => {
        const fields = res.meta.fields || [];
        setParsedData({ data: res.data, fields });
        addLog(`Loaded ${res.data.length.toLocaleString()} rows, ${fields.length} columns`, 'ok');
      },
      error: () => addLog('Failed to parse CSV file', 'err'),
    });
  };

  const loadSample = () => {
    setFileName('sample_transactions.csv');
    setResults([]);
    setAiInsights({});
    setLogs([]);
    const res = Papa.parse<Record<string, string>>(SAMPLE_CSV, { header: true, skipEmptyLines: true });
    setParsedData({ data: res.data, fields: res.meta.fields || [] });
    addLog(`Loaded sample dataset — ${res.data.length} rows`, 'ok');
  };

  // ── Validation ──
  const runValidation = async () => {
    if (!parsedData) return;
    setIsValidating(true);
    setProgress(0);
    setResults([]);
    setAiInsights({});
    setAiError('');
    setActiveTab('results');
    seenIdsRef.current = new Set();

    const { data, fields } = parsedData;
    const cols = detectColumns(fields);
    const validated: RowResult[] = [];
    const BATCH = 150;

    addLog(`Starting validation of ${data.length.toLocaleString()} rows...`, 'info');
    addLog(`Detected columns: ${Object.entries(cols).filter(([,v]) => v && (Array.isArray(v) ? v.length : true)).map(([k]) => k).join(', ')}`, 'info');

    for (let i = 0; i < data.length; i += BATCH) {
      const batch = data.slice(i, Math.min(i + BATCH, data.length));
      batch.forEach((row, bi) => {
        const res = validateRow(row, i + bi + 1, cols, rules, seenIdsRef.current);
        validated.push(res);
        if (res.status === 'invalid' && res.errors[0]) {
          addLog(`Row ${i + bi + 1}: ${res.errors[0]}`, 'err');
        }
      });
      const pct = Math.round(Math.min(i + BATCH, data.length) / data.length * 100);
      setProgress(pct);
      setProgressMsg(`Validating row ${Math.min(i + BATCH, data.length).toLocaleString()} of ${data.length.toLocaleString()}`);
      await new Promise(r => setTimeout(r, 0));
    }

    setResults(validated);
    setIsValidating(false);
    setProgress(100);

    const invalid = validated.filter(r => r.status === 'invalid').length;
    const warn = validated.filter(r => r.status === 'warn').length;
    addLog(`Done — ${validated.length - invalid - warn} valid, ${invalid} invalid, ${warn} warnings`, 'ok');

    // Run AI on flagged rows
    runAIInsights(validated, fields);
  };

  const runAIInsights = async (rows: RowResult[], fields: string[]) => {
    const flagged = rows.filter(r => r.status !== 'valid').slice(0, 30);
    if (flagged.length === 0) return;
    setIsAIRunning(true);
    setAiError('');
    addLog(`Sending ${flagged.length} flagged rows to Gemini for AI analysis...`, 'info');
    try {
      const payload = flagged.map(r => ({
        rowIndex: r.rowIndex,
        data: r.original,
        ruleErrors: r.errors,
        ruleWarnings: r.warnings,
      }));
      const res = await fetch('/api/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: payload, fields }),
      });
      const json = await res.json();
      if (json.insights?.length > 0) {
        const map: Record<number, string> = {};
        json.insights.forEach((i: { rowIndex: number; insight: string }) => { map[i.rowIndex] = i.insight; });
        setAiInsights(map);
        addLog(`Gemini added insights to ${json.insights.length} rows`, 'ok');
      } else {
        addLog('Gemini returned no additional insights', 'info');
      }
      if (json.error) setAiError(json.error);
    } catch {
      addLog('AI analysis unavailable — rule-based results still complete', 'warn');
    }
    setIsAIRunning(false);
  };

  // ── Stats ──
  const total = results.length;
  const validCount = results.filter(r => r.status === 'valid').length;
  const invalidCount = results.filter(r => r.status === 'invalid').length;
  const warnCount = results.filter(r => r.status === 'warn').length;
  const validPct = total ? Math.round((validCount / total) * 100) : 0;

  const filteredResults = results.filter(r =>
    filter === 'all' ? true : r.status === filter
  );

  // ── Downloads ──
  const fields = parsedData?.fields || [];
  const cleanRows = results.filter(r => r.status !== 'invalid');
  const chunks = splitIntoChunks(cleanRows, chunkSize);

  const downloadClean = () => {
    downloadCSV(rowsToCSV(cleanRows, fields, true), 'validated_clean.csv');
  };
  const downloadErrors = () => {
    const errRows = results.filter(r => r.status === 'invalid' || r.status === 'warn');
    downloadCSV(rowsToCSV(errRows, fields, true), 'validation_errors.csv');
  };
  const downloadReport = () => {
    downloadCSV(generateSummaryReport(results, fileName), 'validation_report.csv');
  };
  const downloadChunk = (chunk: RowResult[], idx: number) => {
    downloadCSV(rowsToCSV(chunk, fields, true), `chunk_${String(idx + 1).padStart(2, '0')}.csv`);
  };

  return (
    <div className="min-h-screen bg-bg text-text">
      {/* TOPBAR */}
      <header className="sticky top-0 z-50 flex items-center justify-between px-6 py-3 bg-surface border-b border-border backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent to-purple-400 flex items-center justify-center text-sm font-bold shadow-lg">
            ⚡
          </div>
          <div>
            <span className="font-semibold text-sm tracking-tight">DataGuard</span>
            <span className="text-muted text-xs ml-2">Transaction Validation Platform</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {isAIRunning && (
            <div className="flex items-center gap-2 text-xs text-accent2 animate-pulse">
              <Sparkles size={12} />
              <span>Gemini analyzing…</span>
            </div>
          )}
          <span className="font-mono text-xs px-2 py-1 rounded border border-border2 text-muted">v1.0</span>
          <span className={`font-mono text-xs px-2 py-1 rounded border text-success border-success/30`}>● READY</span>
        </div>
      </header>

      <div className="flex" style={{ minHeight: 'calc(100vh - 53px)' }}>
        {/* SIDEBAR */}
        <aside className="w-64 flex-shrink-0 bg-surface border-r border-border flex flex-col p-4 gap-5 overflow-y-auto">

          {/* Upload */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted mb-2">Data Source</p>
            <div
              className={`relative border-2 border-dashed border-border2 rounded-xl p-6 text-center cursor-pointer transition-all ${isDragging ? 'drag-active' : 'hover:border-accent hover:bg-accent/5'}`}
              onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={e => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files[0];
                if (file) parseFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input ref={fileInputRef} type="file" accept=".csv" className="hidden" onChange={e => { if (e.target.files?.[0]) parseFile(e.target.files[0]); }} />
              <Upload size={24} className="mx-auto mb-2 text-muted" />
              {fileName ? (
                <div>
                  <p className="text-xs font-medium text-text truncate">{fileName}</p>
                  <p className="text-xs text-success mt-1">{parsedData?.data.length.toLocaleString()} rows loaded</p>
                </div>
              ) : (
                <div>
                  <p className="text-xs font-medium text-text">Drop CSV here</p>
                  <p className="text-xs text-muted mt-1">or click to browse</p>
                </div>
              )}
            </div>
            <button
              onClick={loadSample}
              className="mt-2 w-full text-xs py-1.5 rounded-lg border border-border2 text-muted hover:text-accent2 hover:border-accent/40 transition-all"
            >
              Load sample data
            </button>
          </div>

          <div className="border-t border-border" />

          {/* Validation Toggles */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted mb-3">Validation Rules</p>
            <div className="flex flex-col gap-2.5">
              {([
                ['phoneValidation', 'Phone validation', 'Country-aware digit check'],
                ['dateValidation', 'Date format check', 'Multiple formats supported'],
                ['emailValidation', 'Email format', 'RFC-style validation'],
                ['amountValidation', 'Amount integrity', 'Numeric, non-negative'],
                ['nullCheck', 'Null / empty fields', 'Required field detection'],
                ['duplicateCheck', 'Duplicate order IDs', 'Set-based deduplication'],
                ['paymentModeCheck', 'Payment mode', 'Against allowed list'],
              ] as [keyof ValidationRule, string, string][]).map(([key, label, sub]) => (
                <div key={key} className="flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-text">{label}</p>
                    <p className="text-xs text-muted truncate">{sub}</p>
                  </div>
                  <button
                    onClick={() => setRules(r => ({ ...r, [key]: !r[key] }))}
                    className={`relative w-9 h-5 rounded-full transition-colors flex-shrink-0 ${rules[key] ? 'bg-accent' : 'bg-border2'}`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform ${rules[key] ? 'translate-x-4' : 'translate-x-0.5'}`} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-border" />

          {/* Phone Rules */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted mb-2">Phone Rules (digits)</p>
            <div className="flex flex-col gap-1.5">
              {Object.entries(rules.countryPhoneRules).map(([cc, digits]) => (
                <div key={cc} className="flex items-center gap-2">
                  <span className="text-xs text-muted w-6">{cc}</span>
                  <input
                    type="number"
                    value={digits}
                    min={4} max={15}
                    onChange={e => setRules(r => ({
                      ...r,
                      countryPhoneRules: { ...r.countryPhoneRules, [cc]: parseInt(e.target.value) || digits }
                    }))}
                    className="w-14 text-xs px-2 py-1 rounded bg-surface2 border border-border2 text-text font-mono focus:outline-none focus:border-accent"
                  />
                  <span className="text-xs text-muted">digits</span>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-border" />

          {/* Output Settings */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted mb-2">Output</p>
            <div className="flex flex-col gap-2">
              <label className="text-xs text-text">Chunk size (rows)</label>
              <input
                type="number"
                value={chunkSize}
                min={50} max={10000}
                onChange={e => setChunkSize(parseInt(e.target.value) || 500)}
                className="text-xs px-2 py-1.5 rounded bg-surface2 border border-border2 text-text font-mono focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Run Button */}
          <div className="mt-auto">
            <button
              onClick={runValidation}
              disabled={!parsedData || isValidating}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all glow-accent"
            >
              {isValidating ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
              {isValidating ? 'Validating…' : 'Run Validation'}
            </button>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <main className="flex-1 overflow-x-hidden p-6 flex flex-col gap-5">

          {/* STATS CARDS */}
          <div className="grid grid-cols-4 gap-4">
            {[
              { label: 'Total Rows', value: total || '—', cls: 'text-text' },
              { label: 'Valid', value: validCount || '—', cls: 'text-success' },
              { label: 'Invalid', value: invalidCount || '—', cls: 'text-error' },
              { label: 'Warnings', value: warnCount || '—', cls: 'text-warn' },
            ].map(({ label, value, cls }) => (
              <div key={label} className="bg-surface border border-border rounded-xl p-4 animate-in">
                <div className={`font-mono text-2xl font-bold ${cls}`}>{typeof value === 'number' ? value.toLocaleString() : value}</div>
                <div className="text-xs text-muted mt-1">{label}</div>
              </div>
            ))}
          </div>

          {/* PROGRESS BAR */}
          {(isValidating || progress > 0) && (
            <div className="bg-surface border border-border rounded-xl p-4 animate-in">
              <div className="flex justify-between text-xs font-mono text-muted mb-2">
                <span>{progressMsg || 'Ready'}</span>
                <span>{progress}%</span>
              </div>
              <div className="relative h-1.5 bg-border2 rounded-full overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-gradient-to-r from-accent to-purple-400 rounded-full transition-all shimmer-bar"
                  style={{ width: `${progress}%` }}
                />
              </div>

              {/* Log stream */}
              <div
                ref={logRef}
                className="mt-3 font-mono text-xs text-muted max-h-24 overflow-y-auto space-y-0.5"
              >
                {logs.map((l, i) => (
                  <div key={i} className={`${l.type === 'ok' ? 'text-success' : l.type === 'err' ? 'text-error' : l.type === 'warn' ? 'text-warn' : 'text-muted'}`}>
                    {l.type === 'ok' ? '✓' : l.type === 'err' ? '✗' : l.type === 'warn' ? '⚠' : '·'} {l.msg}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TABS */}
          {results.length > 0 && (
            <>
              <div className="flex items-center gap-1 border-b border-border pb-0">
                {([
                  ['results', 'Results', Table],
                  ['stats', 'Statistics', BarChart3],
                  ['download', 'Export', Download],
                ] as [Tab, string, React.ElementType][]).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    className={`flex items-center gap-1.5 px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px ${activeTab === id ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-text'}`}
                  >
                    <Icon size={12} />
                    {label}
                  </button>
                ))}
              </div>

              {/* RESULTS TABLE */}
              {activeTab === 'results' && (
                <div className="bg-surface border border-border rounded-xl overflow-hidden animate-in">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-semibold">
                        {filteredResults.length.toLocaleString()} rows
                        {filter !== 'all' && <span className="text-muted ml-1">({filter})</span>}
                      </span>
                      {isAIRunning && (
                        <div className="flex items-center gap-1 text-xs text-accent2">
                          <Sparkles size={11} className="animate-pulse" />
                          <span>AI analyzing…</span>
                        </div>
                      )}
                    </div>
                    <div className="flex gap-1">
                      {(['all', 'valid', 'invalid', 'warn'] as FilterType[]).map(f => (
                        <button
                          key={f}
                          onClick={() => setFilter(f)}
                          className={`px-2.5 py-1 text-xs rounded-md border transition-all ${filter === f ? 'bg-accent border-accent text-white' : 'border-border2 text-muted hover:text-text'}`}
                        >
                          {f === 'all' ? 'All' : f === 'valid' ? 'Valid' : f === 'invalid' ? 'Errors' : 'Warnings'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-auto max-h-96">
                    <table className="w-full text-xs font-mono">
                      <thead>
                        <tr className="bg-surface2 border-b border-border">
                          <th className="text-left px-3 py-2.5 text-muted font-semibold tracking-wider uppercase text-xs">#</th>
                          <th className="text-left px-3 py-2.5 text-muted font-semibold tracking-wider uppercase text-xs">Status</th>
                          {fields.slice(0, 5).map(f => (
                            <th key={f} className="text-left px-3 py-2.5 text-muted font-semibold tracking-wider uppercase text-xs">{f}</th>
                          ))}
                          <th className="text-left px-3 py-2.5 text-muted font-semibold tracking-wider uppercase text-xs">Issues</th>
                          <th className="text-left px-3 py-2.5 text-muted font-semibold tracking-wider uppercase text-xs">
                            <span className="flex items-center gap-1"><Sparkles size={9} />AI Insight</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredResults.slice(0, 300).map(row => {
                          const allIssues = [...row.errors, ...row.warnings];
                          return (
                            <tr
                              key={row.rowIndex}
                              className={`border-b border-border/50 transition-colors result-row-${row.status}`}
                            >
                              <td className="px-3 py-2 text-muted">{row.rowIndex}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-sans font-semibold
                                  ${row.status === 'valid' ? 'bg-success/15 text-success' :
                                    row.status === 'invalid' ? 'bg-error/15 text-error' :
                                    'bg-warn/15 text-warn'}`}>
                                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                  {row.status.toUpperCase()}
                                </span>
                              </td>
                              {fields.slice(0, 5).map(f => (
                                <td key={f} className="px-3 py-2 text-text max-w-[120px] truncate" title={row.original[f]}>
                                  {row.original[f] || <span className="text-muted">—</span>}
                                </td>
                              ))}
                              <td className="px-3 py-2 max-w-[200px]">
                                <div className="flex flex-wrap gap-1">
                                  {allIssues.slice(0, 2).map((issue, i) => (
                                    <span
                                      key={i}
                                      title={issue}
                                      className={`px-1.5 py-0.5 rounded text-xs font-sans truncate max-w-[160px]
                                        ${row.errors.includes(issue) ? 'bg-error/15 text-error' : 'bg-warn/15 text-warn'}`}
                                    >
                                      {issue.length > 28 ? issue.slice(0, 26) + '…' : issue}
                                    </span>
                                  ))}
                                  {allIssues.length > 2 && <span className="text-muted text-xs">+{allIssues.length - 2}</span>}
                                  {allIssues.length === 0 && <span className="text-success">✓ Clean</span>}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-accent2 max-w-[180px] font-sans text-xs">
                                {aiInsights[row.rowIndex] ? (
                                  <span className="flex items-start gap-1">
                                    <Sparkles size={10} className="mt-0.5 flex-shrink-0" />
                                    <span className="truncate" title={aiInsights[row.rowIndex]}>{aiInsights[row.rowIndex]}</span>
                                  </span>
                                ) : isAIRunning && row.status !== 'valid' ? (
                                  <span className="text-muted animate-pulse">analyzing…</span>
                                ) : (
                                  <span className="text-muted">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {filteredResults.length > 300 && (
                      <div className="px-4 py-3 text-xs text-muted border-t border-border font-sans">
                        Showing 300 of {filteredResults.length.toLocaleString()} rows — download CSV for full data
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STATISTICS TAB */}
              {activeTab === 'stats' && (
                <div className="grid grid-cols-2 gap-4 animate-in">
                  {/* Quality score */}
                  <div className="bg-surface border border-border rounded-xl p-5">
                    <p className="text-xs text-muted mb-3">Data Quality Score</p>
                    <div className="flex items-end gap-3">
                      <div className={`font-mono text-5xl font-bold ${validPct >= 90 ? 'text-success' : validPct >= 70 ? 'text-warn' : 'text-error'}`}>
                        {validPct}%
                      </div>
                      <div className="text-xs text-muted mb-2">
                        {validPct >= 90 ? '✓ Excellent' : validPct >= 70 ? '⚠ Needs Review' : '✗ Requires Cleaning'}
                      </div>
                    </div>
                    <div className="mt-3 h-2 bg-border2 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${validPct >= 90 ? 'bg-success' : validPct >= 70 ? 'bg-warn' : 'bg-error'}`}
                        style={{ width: `${validPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Error breakdown */}
                  <div className="bg-surface border border-border rounded-xl p-5">
                    <p className="text-xs text-muted mb-3">Error Distribution</p>
                    {(() => {
                      const freq: Record<string, number> = {};
                      results.forEach(r => {
                        [...r.errors, ...r.warnings].forEach(e => {
                          const key = e.split(':')[0].trim().split('"')[0].trim();
                          freq[key] = (freq[key] || 0) + 1;
                        });
                      });
                      return Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([key, count]) => (
                        <div key={key} className="flex items-center gap-2 mb-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between text-xs mb-0.5">
                              <span className="text-text truncate">{key}</span>
                              <span className="text-muted ml-2 flex-shrink-0">{count}</span>
                            </div>
                            <div className="h-1 bg-border2 rounded-full overflow-hidden">
                              <div className="h-full bg-error/60 rounded-full" style={{ width: `${(count / total) * 100}%` }} />
                            </div>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>

                  {/* Status breakdown */}
                  <div className="bg-surface border border-border rounded-xl p-5 col-span-2">
                    <p className="text-xs text-muted mb-3">Row Status Breakdown</p>
                    <div className="flex gap-4">
                      {[
                        { label: 'Valid', count: validCount, color: 'bg-success', pct: validPct },
                        { label: 'Invalid', count: invalidCount, color: 'bg-error', pct: total ? Math.round((invalidCount / total) * 100) : 0 },
                        { label: 'Warnings', count: warnCount, color: 'bg-warn', pct: total ? Math.round((warnCount / total) * 100) : 0 },
                      ].map(({ label, count, color, pct }) => (
                        <div key={label} className="flex-1">
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-muted">{label}</span>
                            <span className="font-mono text-text">{count.toLocaleString()} ({pct}%)</span>
                          </div>
                          <div className="h-3 bg-border2 rounded-full overflow-hidden">
                            <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* DOWNLOAD TAB */}
              {activeTab === 'download' && (
                <div className="flex flex-col gap-4 animate-in">
                  <div className="bg-surface border border-border rounded-xl p-5">
                    <p className="text-xs text-muted mb-4">Export Files</p>
                    <div className="flex flex-wrap gap-3">
                      <button onClick={downloadClean} className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-success/15 text-success border border-success/30 text-sm font-medium hover:bg-success/25 transition-all">
                        <CheckCircle size={14} />
                        Download Cleaned CSV
                        <span className="text-xs opacity-70">({cleanRows.length.toLocaleString()} rows)</span>
                      </button>
                      <button onClick={downloadErrors} className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-error/10 text-error border border-error/30 text-sm font-medium hover:bg-error/20 transition-all">
                        <XCircle size={14} />
                        Error Report CSV
                        <span className="text-xs opacity-70">({(invalidCount + warnCount).toLocaleString()} rows)</span>
                      </button>
                      <button onClick={downloadReport} className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-border2 text-text text-sm font-medium hover:border-accent/50 hover:text-accent2 transition-all">
                        <BarChart3 size={14} />
                        Summary Report
                      </button>
                    </div>
                  </div>

                  {/* Chunks */}
                  <div className="bg-surface border border-border rounded-xl p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <p className="text-sm font-medium">File Chunks</p>
                        <p className="text-xs text-muted mt-0.5">{chunks.length} chunk{chunks.length !== 1 ? 's' : ''} × {chunkSize} rows — valid rows only</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {chunks.map((chunk, idx) => (
                        <button
                          key={idx}
                          onClick={() => downloadChunk(chunk, idx)}
                          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface2 border border-border2 text-xs font-mono text-text hover:border-accent/50 hover:text-accent2 transition-all"
                        >
                          <FileText size={12} />
                          chunk_{String(idx + 1).padStart(2, '0')}.csv
                          <span className="text-muted">({chunk.length})</span>
                        </button>
                      ))}
                      {chunks.length === 0 && (
                        <p className="text-xs text-muted">No valid rows to export in chunks.</p>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-3">
                      ✦ Each file includes <span className="font-mono text-accent2">_validation_status</span>, <span className="font-mono text-accent2">_errors</span>, and <span className="font-mono text-accent2">_warnings</span> columns.
                    </p>
                  </div>
                </div>
              )}
            </>
          )}

          {/* EMPTY STATE */}
          {results.length === 0 && !isValidating && (
            <div className="flex-1 flex flex-col items-center justify-center py-20 text-center animate-in">
              <div className="w-16 h-16 rounded-2xl bg-surface2 border border-border flex items-center justify-center mb-4 text-2xl">
                🔍
              </div>
              <h2 className="text-base font-semibold mb-2">No data loaded</h2>
              <p className="text-sm text-muted max-w-sm">
                Upload a CSV file with transaction data, or try the sample dataset to see validation in action.
              </p>
              <button
                onClick={loadSample}
                className="mt-4 px-4 py-2 rounded-lg bg-accent/15 text-accent2 border border-accent/30 text-sm hover:bg-accent/25 transition-all"
              >
                Load sample data →
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
