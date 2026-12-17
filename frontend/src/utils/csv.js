/**
 * CSV helpers (FE guide §17.3).
 *
 * - Cells are quoted per RFC 4180 when they contain a comma, quote, CR or LF.
 * - Untrusted TEXT beginning with a spreadsheet formula trigger (= + - @, after
 *   optional leading whitespace/control characters, or a leading tab/CR) is
 *   prefixed with an apostrophe so spreadsheets treat it as text.
 * - Validated numeric fields (canonical money, integers) are written as-is, so a
 *   negative P&L like "-12.50" is not mistaken for a formula.
 * - Plain strings are always treated as untrusted text. Use csvMoney/csvInteger
 *   explicitly for numbers.
 */

import { moneyToMinor } from './money.js';

const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@']);
const UTF8_BOM = String.fromCodePoint(0xfeff);
const NEEDS_QUOTES = /[",\r\n]/;

/** @typedef {{ type: 'money' | 'integer', value: string | number | bigint }} CsvNumericCell */
/** @typedef {string | number | boolean | null | undefined | CsvNumericCell} CsvCell */

/**
 * Mark a canonical money string as a numeric cell (validated, not defanged).
 * @param {string} value canonical money
 * @returns {CsvNumericCell}
 * @throws {Error} INVALID_MONEY
 */
export function csvMoney(value) {
  moneyToMinor(value); // throws INVALID_MONEY when not canonical
  return { type: 'money', value };
}

/**
 * Mark a safe integer / bigint as a numeric cell.
 * @param {number | bigint} value
 * @returns {CsvNumericCell}
 * @throws {Error} INVALID_INTEGER
 */
export function csvInteger(value) {
  const ok = typeof value === 'bigint' || (typeof value === 'number' && Number.isSafeInteger(value));
  if (!ok) throw new Error('INVALID_INTEGER');
  return { type: 'integer', value };
}

/**
 * Neutralise spreadsheet formulas in untrusted text.
 * @param {string} text
 * @returns {string}
 */
export function defuseFormula(text) {
  if (text.startsWith('\t') || text.startsWith('\r')) return `'${text}`;
  for (const char of text) {
    const code = char.codePointAt(0);
    // skip leading whitespace and control characters
    if (code <= 0x20 || code === 0x7f || /\s/.test(char)) continue;
    return FORMULA_TRIGGERS.has(char) ? `'${text}` : text;
  }
  return text;
}

function quoteIfNeeded(text) {
  return NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * Serialise one cell. `null` / `undefined` become an empty cell (never "0").
 * @param {CsvCell} cell
 * @returns {string}
 */
export function csvCell(cell) {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object') {
    // Re-validate so a hand-built object cannot smuggle text past the defence.
    if (cell.type === 'money') return quoteIfNeeded(csvMoney(cell.value).value);
    if (cell.type === 'integer') return csvInteger(cell.value).value.toString();
    throw new Error('INVALID_CSV_CELL');
  }
  return quoteIfNeeded(defuseFormula(String(cell)));
}

/**
 * Build a CSV document.
 * @param {CsvCell[][]} rows
 * @param {{ bom?: boolean }} [options] bom: prepend UTF-8 BOM for spreadsheet opening
 * @returns {string} CRLF-separated rows
 */
export function buildCsv(rows, { bom = false } = {}) {
  const body = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  return bom ? `${UTF8_BOM}${body}` : body;
}
