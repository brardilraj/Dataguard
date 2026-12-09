// lib/validator.ts
// Rule-based validation engine — runs client-side for speed

export interface ValidationRule {
  phoneValidation: boolean;
  dateValidation: boolean;
  emailValidation: boolean;
  amountValidation: boolean;
  nullCheck: boolean;
  duplicateCheck: boolean;
  paymentModeCheck: boolean;
  allowedPaymentModes: string[];
  countryPhoneRules: Record<string, number>;
}

export interface RowResult {
  rowIndex: number;
  original: Record<string, string>;
  status: 'valid' | 'invalid' | 'warn';
  errors: string[];
  warnings: string[];
  aiInsight?: string;
}

export const DEFAULT_RULES: ValidationRule = {
  phoneValidation: true,
  dateValidation: true,
  emailValidation: true,
  amountValidation: true,
  nullCheck: true,
  duplicateCheck: true,
  paymentModeCheck: true,
  allowedPaymentModes: ['cash','card','upi','netbanking','wallet','cod','online','credit','debit','paypal','stripe','neft','rtgs','cheque'],
  countryPhoneRules: {
    IN: 10,
    SG: 8,
    US: 10,
    GB: 11,
    AU: 9,
    AE: 9,
    JP: 10,
    CA: 10,
    DE: 10,
    FR: 9,
  },
};

// ── Column auto-detection ──
export function detectColumns(fields: string[]) {
  const lower = (f: string) => f.toLowerCase();
  return {
    phone:    fields.find(f => /phone|mobile|contact|tel/.test(lower(f))),
    country:  fields.find(f => /country.?code|country|cc/.test(lower(f))),
    email:    fields.find(f => /email|mail/.test(lower(f))),
    amount:   fields.find(f => /amount|price|total|cost|value|revenue/.test(lower(f))),
    orderId:  fields.find(f => /order.?id|txn|transaction|id/.test(lower(f))),
    payment:  fields.find(f => /payment|pay.?mode|method/.test(lower(f))),
    dates:    fields.filter(f => /date|timestamp|time|created|signup|dob|delivery/.test(lower(f))),
    name:     fields.find(f => /name|customer/.test(lower(f))),
    product:  fields.find(f => /product|item|sku/.test(lower(f))),
    quantity: fields.find(f => /qty|quantity/.test(lower(f))),
  };
}

// ── Individual validators ──
export function validatePhone(phone: string | undefined, countryCode: string | undefined, rules: ValidationRule): string | null {
  if (!phone || phone.trim() === '') return 'Phone number is missing';
  const digits = phone.replace(/[\s\-\+\(\)\.]/g, '').replace(/^00/, '');
  if (!/^\d+$/.test(digits)) return `Phone "${phone}" contains non-numeric characters`;
  const cc = countryCode?.trim().toUpperCase();
  if (cc && rules.countryPhoneRules[cc]) {
    const expected = rules.countryPhoneRules[cc];
    // Strip leading country code digit(s) and recheck
    if (digits.length === expected) return null;
    // Some countries allow +1 prefix (US/CA)
    if (digits.length === expected + 1 && ['US','CA','IN'].includes(cc)) return null;
    return `Phone "${phone}" has ${digits.length} digits; ${cc} requires ${expected}`;
  }
  if (digits.length < 7 || digits.length > 15) {
    return `Phone "${phone}" has ${digits.length} digits (expected 7–15)`;
  }
  return null;
}

export function validateEmail(email: string | undefined): string | null {
  if (!email || email.trim() === '') return 'Email is missing';
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return `Email "${trimmed}" is not valid`;
  return null;
}

const DATE_PATTERNS: RegExp[] = [
  /^\d{4}-\d{2}-\d{2}$/,                    // YYYY-MM-DD
  /^\d{2}-\d{2}-\d{4}$/,                    // DD-MM-YYYY
  /^\d{2}\/\d{2}\/\d{4}$/,                  // MM/DD/YYYY or DD/MM/YYYY
  /^\d{4}\/\d{2}\/\d{2}$/,                  // YYYY/MM/DD
  /^\d{2}\.\d{2}\.\d{4}$/,                  // DD.MM.YYYY
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/,        // ISO datetime
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/,        // SQL datetime
];

export function validateDate(val: string | undefined, field: string): string | null {
  if (!val || val.trim() === '') return null; // Empty optional dates are OK
  const trimmed = val.trim();
  const matchesFormat = DATE_PATTERNS.some(p => p.test(trimmed));
  if (!matchesFormat) return `"${trimmed}" in ${field} is not a recognised date format`;

  // Logical check — normalise to parseable form
  const normalised = trimmed
    .replace(/^(\d{2})-(\d{2})-(\d{4})$/, '$3-$2-$1')
    .replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$1-$2');
  const d = new Date(normalised);
  if (isNaN(d.getTime())) return `"${trimmed}" in ${field} is an invalid calendar date`;
  // Sanity check — not before 2000 or more than 5 years in future
  const year = d.getFullYear();
  if (year < 2000 || year > new Date().getFullYear() + 5) {
    return `Date "${trimmed}" in ${field} is outside plausible range (2000–${new Date().getFullYear() + 5})`;
  }
  return null;
}

export function validateAmount(val: string | undefined, field: string): string | null {
  if (!val || val.trim() === '') return `${field} is missing`;
  const num = parseFloat(val.replace(/,/g, ''));
  if (isNaN(num)) return `${field} "${val}" is not a number`;
  if (num < 0) return `${field} "${val}" is negative`;
  if (num === 0) return null; // 0 is a warning handled separately
  return null;
}

export function validatePaymentMode(val: string | undefined, allowed: string[]): string | null {
  if (!val || val.trim() === '') return null; // warn, not error
  if (!allowed.includes(val.trim().toLowerCase())) {
    return `Payment mode "${val}" is not in allowed list`;
  }
  return null;
}

// ── Main per-row validator ──
export function validateRow(
  row: Record<string, string>,
  rowIndex: number,
  cols: ReturnType<typeof detectColumns>,
  rules: ValidationRule,
  seenIds: Set<string>
): Omit<RowResult, 'aiInsight'> {
  const errors: string[] = [];
  const warnings: string[] = [];

  // NULL checks on key fields
  if (rules.nullCheck) {
    const required = [cols.orderId, cols.email, cols.phone, cols.name].filter(Boolean) as string[];
    required.forEach(f => {
      if (!row[f] || row[f].trim() === '') errors.push(`Required field "${f}" is empty`);
    });
  }

  // DUPLICATE ORDER ID
  if (rules.duplicateCheck && cols.orderId) {
    const oid = row[cols.orderId]?.trim();
    if (oid) {
      if (seenIds.has(oid)) errors.push(`Duplicate order ID: "${oid}"`);
      else seenIds.add(oid);
    }
  }

  // PHONE
  if (rules.phoneValidation && cols.phone) {
    const err = validatePhone(row[cols.phone], cols.country ? row[cols.country] : undefined, rules);
    if (err) errors.push(err);
  }

  // EMAIL
  if (rules.emailValidation && cols.email) {
    const err = validateEmail(row[cols.email]);
    if (err) errors.push(err);
  }

  // DATE FIELDS
  if (rules.dateValidation) {
    cols.dates.forEach(dc => {
      const err = validateDate(row[dc], dc);
      if (err) errors.push(err);
    });
  }

  // AMOUNT
  if (rules.amountValidation && cols.amount) {
    const err = validateAmount(row[cols.amount], cols.amount);
    if (err) errors.push(err);
    // Zero-amount warning
    const num = parseFloat((row[cols.amount] || '').replace(/,/g, ''));
    if (!isNaN(num) && num === 0) warnings.push(`${cols.amount} is zero — verify if intentional`);
  }

  // QUANTITY
  if (cols.quantity) {
    const qty = parseFloat(row[cols.quantity] || '');
    if (!isNaN(qty) && qty <= 0) warnings.push(`Quantity is ${qty} — expected positive`);
  }

  // PAYMENT MODE
  if (rules.paymentModeCheck && cols.payment) {
    const pm = row[cols.payment];
    if (!pm || pm.trim() === '') {
      warnings.push('Payment mode is missing');
    } else {
      const err = validatePaymentMode(pm, rules.allowedPaymentModes);
      if (err) warnings.push(err);
    }
  }

  // Country code without rule (info warning)
  if (cols.country && cols.phone) {
    const cc = row[cols.country]?.trim().toUpperCase();
    if (cc && !rules.countryPhoneRules[cc]) {
      warnings.push(`No phone rule configured for country "${cc}" — generic check applied`);
    }
  }

  const status: RowResult['status'] =
    errors.length > 0 ? 'invalid' : warnings.length > 0 ? 'warn' : 'valid';

  return { rowIndex, original: row, status, errors, warnings };
}
