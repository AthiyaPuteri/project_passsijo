/**
 * Checks that the database schema is the version this code expects (developer guide 5.1, 7.1).
 *
 * The schema is built by the Python generator in `database_template/` (see its README); the API
 * never changes it. At startup the API and the worker compare EVERY table and column of the
 * database (tables starting with BNS_ in the current schema) with src/db/schemaManifest.json, which is
 * made from the same definition (database_template/tools/schema_v11.json, version 1.1):
 *   - a table or column the code expects is missing, or has another type or size -> refuse to start;
 *   - a table or column the manifest does not know -> allowed (a newer schema), but reported.
 * So a database built from older or newer scripts is found at startup, not on a real request.
 *
 * When the schema changes: rebuild it, then run `npm run schema:manifest`.
 */
import { readSchemaManifest } from './schemaManifest.js';

/** The type of one all_tab_columns row, written as in the schema definition ("NUMBER(15,2)"). */
export function columnType({ DATA_TYPE: type, CHAR_LENGTH: chars, CHAR_USED: charUsed, DATA_PRECISION: precision, DATA_SCALE: scale }) {
  if (type === 'VARCHAR2') return charUsed === 'C' ? `VARCHAR2(${chars} CHAR)` : `VARCHAR2(${chars})`;
  if (type === 'NUMBER') {
    if (precision === null || precision === undefined) return 'NUMBER';
    return Number(scale ?? 0) === 0 ? `NUMBER(${precision})` : `NUMBER(${precision},${scale})`;
  }
  if (/^TIMESTAMP\(6\)$/.test(type)) return 'TIMESTAMP';
  return type;
}

/**
 * Compares the database's tables and columns with the manifest.
 * @param {Record<string, Record<string, string>>} expected manifest tables
 * @param {{ TABLE_NAME: string, COLUMN_NAME: string }[]} rows all_tab_columns rows
 * @returns {{ missing: string[], different: string[], extra: string[] }} "TABLE.COLUMN" (+ types)
 */
export function compareSchema(expected, rows) {
  const actual = new Map();
  for (const row of rows) actual.set(`${row.TABLE_NAME}.${row.COLUMN_NAME}`, columnType(row));
  const missing = [];
  const different = [];
  const known = new Set();
  for (const [table, columns] of Object.entries(expected)) {
    for (const [column, type] of Object.entries(columns)) {
      const key = `${table}.${column}`;
      known.add(key);
      if (!actual.has(key)) missing.push(key);
      else if (actual.get(key) !== type) different.push(`${key}: expected ${type}, found ${actual.get(key)}`);
    }
  }
  const extra = [...actual.keys()].filter((key) => !known.has(key));
  return { missing, different, extra };
}

/**
 * @param {import('oracledb').Connection} connection
 * @returns {Promise<{ ok: boolean, version: string, missing: string[], different: string[], extra: string[] }>}
 */
export async function checkSchema(connection) {
  const manifest = readSchemaManifest();
  // CURRENT_SCHEMA and not the user: on a server the app signs in as a user that does not own the tables.
  const result = await connection.execute(
    `SELECT table_name, column_name, data_type, char_length, char_used, data_precision, data_scale
       FROM all_tab_columns
      WHERE owner = SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA')
        AND table_name LIKE 'BNS\\_%' ESCAPE '\\'
        AND table_name IN (SELECT table_name FROM all_tables WHERE owner = SYS_CONTEXT('USERENV', 'CURRENT_SCHEMA'))`,
  );
  const { missing, different, extra } = compareSchema(manifest.tables, result.rows);
  return { ok: missing.length === 0 && different.length === 0, version: manifest.version, missing, different, extra };
}

/** The two ledger triggers (database_template/db/08-trigger.sql), each with a change it must refuse and its error number. */
const LEDGER_TRIGGERS = [
  { trigger: 'BNS_TRG_LEDGER_JOURNAL_LOCK', refusal: 20101, sql: `UPDATE bns_ledger_journal SET status = status WHERE status = 'POSTED' AND ROWNUM = 1` },
  {
    trigger: 'BNS_TRG_LEDGER_ENTRY_LOCK',
    refusal: 20103,
    sql: `UPDATE bns_ledger_entry SET line_no = line_no WHERE journal_id = (SELECT MIN(journal_id) FROM bns_ledger_journal WHERE status = 'POSTED')`,
  },
];

/**
 * Finds a ledger trigger that is missing, disabled or invalid, by trying what it must refuse. Nothing is changed: each
 * try writes the value that is already there and is rolled back. Tried and not looked up, because Oracle does not list
 * the owner's triggers for a user that only reads and writes rows (bions_app on the AWS server).
 * @returns {Promise<{ tested: boolean, problems: string[] }>} tested = false while the ledger has no posted journal
 */
export async function checkLedgerTriggers(connection) {
  let tested = true;
  const problems = [];
  for (const { trigger, refusal, sql } of LEDGER_TRIGGERS) {
    try {
      const { rowsAffected } = await connection.execute(sql);
      if (rowsAffected > 0) problems.push(`${trigger} is missing or disabled`);
      else tested = false;
    } catch (error) {
      if (error.errorNum === 4098) problems.push(`${trigger} is invalid`); // ORA-04098: it did not compile
      else if (error.errorNum !== refusal) throw error;
    } finally {
      await connection.rollback();
    }
  }
  return { tested, problems };
}
