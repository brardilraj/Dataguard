// lib/chunker.ts
import type { RowResult } from './validator';

export function rowsToCSV(rows: RowResult[], fields: string[], includeStatus = true): string {
  const exportFields = includeStatus
    ? [...fields, '_validation_status', '_errors', '_warnings']
    : fields;

  const escape = (val: string) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return /[,"\n\r]/.test(s) ? `"${s}"` : s;
  };

  const header = exportFields.map(escape).join(',');
  const lines = rows.map(row => {
    return exportFields.map(f => {
      if (f === '_validation_status') return escape(row.status);
      if (f === '_errors') return escape(row.errors.join(' | '));
      if (f === '_warnings') return escape(row.warnings.join(' | '));
      return escape(row.original[f] ?? '');
    }).join(',');
  });
  return [header, ...lines].join('\n');
}

export function splitIntoChunks<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export function downloadCSV(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function generateSummaryReport(results: RowResult[], filename: string): string {
  const total = results.length;
  const valid = results.filter(r => r.status === 'valid').length;
  const invalid = results.filter(r => r.status === 'invalid').length;
  const warn = results.filter(r => r.status === 'warn').length;

  // Error frequency
  const errorFreq: Record<string, number> = {};
  results.forEach(r => {
    r.errors.forEach(e => {
      const key = e.split(':')[0].trim();
      errorFreq[key] = (errorFreq[key] || 0) + 1;
    });
    r.warnings.forEach(w => {
      const key = `WARN: ${w.split(':')[0].trim()}`;
      errorFreq[key] = (errorFreq[key] || 0) + 1;
    });
  });

  const topErrors = Object.entries(errorFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);

  const lines = [
    `DataGuard Validation Report`,
    `Generated: ${new Date().toISOString()}`,
    `Source File: ${filename}`,
    ``,
    `SUMMARY`,
    `Total Rows,${total}`,
    `Valid,${valid} (${((valid/total)*100).toFixed(1)}%)`,
    `Invalid,${invalid} (${((invalid/total)*100).toFixed(1)}%)`,
    `Warnings,${warn} (${((warn/total)*100).toFixed(1)}%)`,
    ``,
    `TOP ERROR TYPES`,
    `Error Type,Count`,
    ...topErrors.map(([k, v]) => `${k},${v}`),
    ``,
    `INVALID ROW DETAILS`,
    `Row,Errors,Warnings`,
    ...results
      .filter(r => r.status === 'invalid')
      .map(r => `${r.rowIndex},"${r.errors.join(' | ')}","${r.warnings.join(' | ')}"`)
  ];
  return lines.join('\n');
}
