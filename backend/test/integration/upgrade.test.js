/**
 * MIG-01 against real Oracle: upgrading a schema in place keeps every row (slice B4).
 *
 * The test makes the TEST schema look like an older version (both ledger triggers dropped, the
 * validation view replaced by an old, empty one), runs the same upgrade as `npm run db:upgrade`,
 * and checks:
 *   - the triggers and the view are back, VALID, and the triggers work again (ORA-20101);
 *   - every BNS_ table has exactly as many rows as before;
 *   - the data checks give the same answer as before.
 * It also shows that `npm run db:check` finds these triggers when they are gone, switched off or broken.
 * It also shows that `npm run db:check` finds these triggers when they are gone, switched off or broken.
 * The schema must be a *_test schema; the test restores the objects even when it fails.
 */
import { fileURLToPath } from 'node:url';
import { runDataChecks } from '../../src/db/dataChecks.js';
import { checkLedgerTriggers } from '../../src/db/schemaCheck.js';
import { countRows, upgradeDatabase } from '../../src/db/upgrade.js';
import { createOracleTestApp, describeOracle } from '../helpers/oracleTestApp.js';

const SQL_DIR = fileURLToPath(new URL('../../../database_template/db', import.meta.url));

describeOracle('Upgrade in place on Oracle (MIG-01)', () => {
  let db;
  let close;

  beforeAll(async () => {
    ({ db, close } = await createOracleTestApp());
  });

  afterAll(async () => {
    await close?.();
  });

  const run = (sql, binds = {}) => db.withConnection(async (c) => (await c.execute(sql, binds)).rows);
  const ledgerTriggers = () => run(`SELECT trigger_name, status FROM user_triggers WHERE trigger_name LIKE 'BNS\\_TRG\\_%' ESCAPE '\\' ORDER BY trigger_name`);

  const triggerCheck = () => db.withConnection(checkLedgerTriggers);

  test('npm run db:check finds a ledger trigger that is switched off or did not compile', async () => {
    expect(await triggerCheck()).toEqual({ tested: true, problems: [] });
    try {
      await run('ALTER TRIGGER bns_trg_ledger_journal_lock DISABLE');
      // Oracle saves a trigger with a mistake in it and only gives a warning.
      await run('CREATE OR REPLACE TRIGGER bns_trg_ledger_entry_lock BEFORE INSERT OR UPDATE OR DELETE ON bns_ledger_entry FOR EACH ROW BEGIN no_such_procedure; END;');
      expect(await triggerCheck()).toEqual({
        tested: true,
        problems: ['BNS_TRG_LEDGER_JOURNAL_LOCK is missing or disabled', 'BNS_TRG_LEDGER_ENTRY_LOCK is invalid'],
      });
    } finally {
      await upgradeDatabase(db, { sqlDir: SQL_DIR }); // also switches a trigger on again
    }
    expect(await triggerCheck()).toEqual({ tested: true, problems: [] });
  });

  test('an old schema is upgraded without touching a single row', async () => {
    const before = await db.withConnection(countRows);
    const checksBefore = await db.withConnection(runDataChecks);
    const postedJournal = (await run(`SELECT MIN(journal_id) AS id FROM bns_ledger_journal WHERE status = 'POSTED'`))[0].ID;

    try {
      // 1. Pretend this schema was built before the triggers and with an older validation view.
      await run('DROP TRIGGER bns_trg_ledger_journal_lock');
      await run('DROP TRIGGER bns_trg_ledger_entry_lock');
      await run(`CREATE OR REPLACE VIEW bns_cek_validasi AS
                 SELECT CAST(NULL AS VARCHAR2(60)) AS aturan, CAST(NULL AS VARCHAR2(60)) AS tabel,
                        CAST(NULL AS VARCHAR2(60)) AS kunci, CAST(NULL AS VARCHAR2(400)) AS detail
                   FROM dual WHERE 1 = 0`);
      expect(await ledgerTriggers()).toEqual([]);
      expect(await triggerCheck()).toEqual({
        tested: true,
        problems: ['BNS_TRG_LEDGER_JOURNAL_LOCK is missing or disabled', 'BNS_TRG_LEDGER_ENTRY_LOCK is missing or disabled'],
      });

      // 2. Upgrade.
      const report = await upgradeDatabase(db, { sqlDir: SQL_DIR });
      expect(report).toMatchObject({ ok: true, changedTables: [], objectProblems: [], schemaMissing: [] });
      expect(report.replaced).toHaveLength(6);
    } finally {
      if ((await ledgerTriggers()).length < 2) await upgradeDatabase(db, { sqlDir: SQL_DIR });
    }

    // 3. The objects are back and work.
    expect(await ledgerTriggers()).toEqual([
      { TRIGGER_NAME: 'BNS_TRG_LEDGER_ENTRY_LOCK', STATUS: 'ENABLED' },
      { TRIGGER_NAME: 'BNS_TRG_LEDGER_JOURNAL_LOCK', STATUS: 'ENABLED' },
    ]);
    await expect(
      db.withTransaction((c) => c.execute('UPDATE bns_ledger_journal SET effective_at = effective_at WHERE journal_id = :id', { id: postedJournal })),
    ).rejects.toMatchObject({ errorNum: 20101 });
    const viewText = await run(`SELECT text_vc FROM user_views WHERE view_name = 'BNS_CEK_VALIDASI'`);
    expect(viewText[0].TEXT_VC).toContain('EKSEKUSI_MELEBIHI_ORDER');

    // 4. Not one row changed, and the data checks say the same as before.
    expect(await db.withConnection(countRows)).toEqual(before);
    const checksAfter = await db.withConnection(runDataChecks);
    expect(checksAfter.problems).toBe(checksBefore.problems);
    expect(checksAfter.view).toEqual(checksBefore.view);
  });
});
