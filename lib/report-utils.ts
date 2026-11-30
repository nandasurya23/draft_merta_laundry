import crypto from 'crypto';

export interface KiloDetailInput {
  weight: number;
  pricePerKg: number;
  totalItemCount?: number;
}

export interface UnitDetailInput {
  items: Array<{ name?: string; qty: number; unitPrice: number }>;
}

export interface CashierRecapEntry {
  cashierName: string;
  totalCreatedCount: number;
  totalPaidCount: number;
  totalCashReceived: number;
}

export const OUTLET_TIMEZONE = 'Asia/Makassar';
export const WITA_OFFSET_MS = 8 * 60 * 60 * 1000; // UTC+8 (WITA)

function makeWitaDate(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number
): Date {
  return new Date(Date.UTC(year, monthIndex, day, hour, minute, second, ms) - WITA_OFFSET_MS);
}

/**
 * Computes WITA (Asia/Makassar, UTC+8) start and end Date boundaries deterministically,
 * independent of the server's OS timezone (e.g. UTC on Vercel Serverless).
 */
export function getPeriodDateRange(
  period: string,
  customStart?: string | null,
  customEnd?: string | null,
  now: Date = new Date()
): { startDate: Date; endDate: Date } {
  const shiftedNow = new Date(now.getTime() + WITA_OFFSET_MS);
  const yNow = shiftedNow.getUTCFullYear();
  const mNow = shiftedNow.getUTCMonth();
  const dNow = shiftedNow.getUTCDate();

  let endDate = makeWitaDate(yNow, mNow, dNow, 23, 59, 59, 999);
  let startDate: Date;

  if (customStart || customEnd) {
    if (customStart) {
      const [y, m, d] = customStart.split('-').map(Number);
      startDate = makeWitaDate(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
    } else {
      startDate = new Date(0);
    }
    if (customEnd) {
      const [y, m, d] = customEnd.split('-').map(Number);
      endDate = makeWitaDate(y, (m || 1) - 1, d || 1, 23, 59, 59, 999);
    }
    return { startDate, endDate };
  }

  switch (period) {
    case 'today':
      startDate = makeWitaDate(yNow, mNow, dNow, 0, 0, 0, 0);
      break;
    case 'week': {
      const dayOfWeek = shiftedNow.getUTCDay();
      startDate = makeWitaDate(yNow, mNow, dNow - dayOfWeek, 0, 0, 0, 0);
      break;
    }
    case 'month':
      startDate = makeWitaDate(yNow, mNow, 1, 0, 0, 0, 0);
      break;
    case 'year':
      startDate = makeWitaDate(yNow, 0, 1, 0, 0, 0, 0);
      break;
    case 'all':
    default:
      startDate = new Date(0);
  }

  return { startDate, endDate };
}

/**
 * Escapes CSV cell values and neutralizes CSV formula injection (CWE-1236).
 */
export function escapeCSV(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }

  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Calculates integer grandTotal (Rupiah) and totalItem count from kiloan & satuan details.
 */
export function calculateTransactionTotals(
  kiloDetail?: KiloDetailInput | null,
  unitDetail?: UnitDetailInput | null
): { grandTotal: number; totalItem: number } {
  let grandTotal = 0;
  let totalItem = 0;

  if (kiloDetail) {
    grandTotal += Math.round(kiloDetail.weight * kiloDetail.pricePerKg);
    totalItem += kiloDetail.totalItemCount || 0;
  }

  if (unitDetail?.items) {
    grandTotal += unitDetail.items.reduce(
      (sum, item) => sum + Math.round(item.qty * item.unitPrice),
      0
    );
    totalItem += unitDetail.items.reduce((sum, item) => sum + item.qty, 0);
  }

  return { grandTotal, totalItem };
}

/**
 * Merges created transaction counts and paid settlement sums per cashier, sorted by cash received descending.
 */
export function mergeCashierRecap(
  createdRows: Array<{ cashier_name: string; total_created_count: string | number }>,
  paidRows: Array<{
    cashier_name: string;
    total_paid_count: string | number;
    total_cash_received: string | number;
  }>
): CashierRecapEntry[] {
  const recapMap = new Map<string, CashierRecapEntry>();

  for (const row of createdRows) {
    const name = row.cashier_name;
    recapMap.set(name, {
      cashierName: name,
      totalCreatedCount: parseInt(String(row.total_created_count), 10) || 0,
      totalPaidCount: 0,
      totalCashReceived: 0,
    });
  }

  for (const row of paidRows) {
    const name = row.cashier_name;
    const existing = recapMap.get(name) || {
      cashierName: name,
      totalCreatedCount: 0,
      totalPaidCount: 0,
      totalCashReceived: 0,
    };
    existing.totalPaidCount = parseInt(String(row.total_paid_count), 10) || 0;
    existing.totalCashReceived = parseInt(String(row.total_cash_received), 10) || 0;
    recapMap.set(name, existing);
  }

  return Array.from(recapMap.values()).sort(
    (a, b) => b.totalCashReceived - a.totalCashReceived || b.totalCreatedCount - a.totalCreatedCount
  );
}

/**
 * Derives a 3-letter uppercase invoice prefix from the laundry name (e.g. "Merta Laundry" -> "MRT").
 */
export function getLaundryInvoicePrefix(laundryName?: string | null): string {
  const words = (laundryName || '')
    .trim()
    .toUpperCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Z]/g, ''))
    .filter(Boolean);

  if (words.length === 0) return 'TRX';

  const target = words.find((w) => w !== 'LAUNDRY') || words[0];
  if (target.length <= 3) return target;

  const pickedIndices = new Set<number>([0]);
  for (let i = 1; i < target.length && pickedIndices.size < 3; i++) {
    if (!'AEIOU'.includes(target[i])) {
      pickedIndices.add(i);
    }
  }
  for (let i = 1; i < target.length && pickedIndices.size < 3; i++) {
    pickedIndices.add(i);
  }

  return Array.from(pickedIndices)
    .sort((a, b) => a - b)
    .map((idx) => target[idx])
    .join('');
}

/**
 * Generates an invoice number in format: <PREFIX>-<DDMMYY>-<6-CHAR-HEX> (17 chars, fits VARCHAR(20)).
 */
export function generateInvoiceNumber(
  laundryName?: string | null,
  date: Date = new Date(),
  randomHex?: string
): string {
  const prefix = getLaundryInvoicePrefix(laundryName);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  const hex = (randomHex || crypto.randomBytes(3).toString('hex')).toUpperCase();
  return `${prefix}-${dd}${mm}${yy}-${hex}`;
}
