/**
 * The part of the restore check (S16) that the other checks do not cover: do the files belong to the restored
 * database, does the API on it still give a document to its owner only, and is a request from before the backup
 * still answered by its key? Changes nothing but two sign-ins.
 *
 * Runs inside the isolated copy of infra/restore-check.yml, after `db:check` and `check:data`. Steps for a backup
 * and a real recovery: docs/runbooks/backup-restore.md.
 */
import { createHash, randomBytes } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/oracle.js';
import { createFileStorage } from '../src/shared/fileStorage.js';
import { createSilentLogger } from '../src/shared/logger.js';

const API = 'http://api:3000/api/v1';
const MAILPIT = 'http://mailpit:8025/api/v1';
// The database scripts name these documents and uploads without delivering a file; the app never makes such a key.
const SAMPLE_FILES = 'sim/%';

let failed = 0;
function report(passed, text) {
  if (!passed) failed += 1;
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${text}`);
}

/** Every file the database still offers must be there, with the content its checksum describes. */
async function checkFiles(rows, storage) {
  const problems = [];
  for (const { STORAGE_KEY: key, SHA256: sha256 } of rows) {
    const content = await storage.read(key).catch(() => null);
    if (!content) problems.push(`${key}: missing`);
    else if (createHash('sha256').update(content).digest('hex') !== sha256.toLowerCase()) problems.push(`${key}: other content`);
  }
  report(rows.length > 0 && problems.length === 0, `files: ${rows.length - problems.length} of ${rows.length} are there and unchanged`);
  for (const problem of problems) console.log(`       ${problem}`);
}

const call = (path, { token, body } = {}) =>
  fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });

/** Signs a demo user in as a new phone, with the code from the mailbox of this isolated copy. */
async function signIn(username) {
  const deviceKey = randomBytes(32).toString('base64url');
  const login = await call('/auth/login', { body: { username, password: process.env.DEV_DEMO_PASSWORD, clientType: 'MOBILE', deviceKey } });
  if (login.status !== 202) throw new Error(`${username} cannot sign in: ${login.status}`);
  const { challengeId } = await login.json();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { messages } = await (await fetch(`${MAILPIT}/messages?limit=1`)).json();
    if (messages.length > 0) {
      const mail = await (await fetch(`${MAILPIT}/message/${messages[0].ID}`)).json();
      await fetch(`${MAILPIT}/messages`, { method: 'DELETE' });
      const code = /sign-in code is (\d{6})\b/.exec(mail.Text)[1];
      return (await (await call('/auth/login/verify', { body: { challengeId, code, deviceKey } })).json()).accessToken;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no sign-in code arrived for ${username}`);
}

async function main() {
  const config = loadConfig(process.env);
  const db = await createDatabase(config.db, createSilentLogger());
  const rowsOf = async (sql, binds = {}) => (await db.withConnection((connection) => connection.execute(sql, binds))).rows;
  try {
    // Before the sign-ins below, because those add a session and a message of their own.
    const [facts] = await rowsOf(
      `SELECT (SELECT TO_CHAR(MAX(created_at), 'YYYY-MM-DD HH24:MI:SS') FROM bns_audit_event) AS newest,
              (SELECT COUNT(*) FROM bns_auth_session WHERE status = 'ACTIVE') AS sessions,
              (SELECT COUNT(*) FROM bns_outbox_event WHERE status IN ('PENDING', 'PROCESSING', 'RETRY')) AS messages FROM dual`,
    );
    console.log(`info newest record: ${facts.NEWEST} UTC (later work is lost); open sessions: ${facts.SESSIONS}; events waiting for a worker: ${facts.MESSAGES}`);

    const documents = await rowsOf(
      `SELECT d.generated_document_id, d.storage_key, d.sha256, u.username
         FROM bns_generated_document d
         JOIN bns_investment_account a ON a.account_id = d.account_id
         JOIN bns_app_users u ON u.user_id = a.user_id
        WHERE d.status = 'GENERATED' AND d.storage_key NOT LIKE :sample`,
      { sample: SAMPLE_FILES },
    );
    const uploads = await rowsOf("SELECT storage_key, sha256 FROM bns_stored_file WHERE status = 'CLEAN' AND purged_at IS NULL AND storage_key NOT LIKE :sample", { sample: SAMPLE_FILES });
    await checkFiles([...documents, ...uploads], createFileStorage({ root: config.storage.root }));

    const own = documents.find((row) => row.USERNAME === 'sim.budi');
    if (!own) throw new Error('sim.budi has no document to test with: ask for a statement in the app, then make the backup again');
    const path = `/documents/${own.GENERATED_DOCUMENT_ID}/download`;
    const token = await signIn('sim.budi');
    const download = await call(path, { token });
    const sha256 = createHash('sha256').update(Buffer.from(await download.arrayBuffer())).digest('hex');
    report(download.status === 200 && sha256 === own.SHA256.toLowerCase(), 'the owner downloads a document, and it is the original');
    report((await call(path, { token: await signIn('sim.rina') })).status === 404, 'another customer gets 404 for the same document');

    // A phone that never saw the answer to an order asks for it by its key, also after a restore.
    const [receipt] = await rowsOf(
      `SELECT i.idempotency_key, i.operation_code, i.outcome, i.http_status, i.resource_key
         FROM bns_api_idempotency i JOIN bns_app_users u ON u.user_id = i.user_id
        WHERE u.username = 'sim.budi' AND i.completed_at IS NOT NULL
        ORDER BY i.completed_at DESC FETCH FIRST 1 ROW ONLY`,
    );
    if (receipt) {
      const answer = await call(`/requests/${receipt.IDEMPOTENCY_KEY}?operation=${receipt.OPERATION_CODE}`, { token });
      const found = await answer.json();
      const isSame = found.outcome === receipt.OUTCOME && String(found.httpStatus) === receipt.HTTP_STATUS && found.resourceKey === receipt.RESOURCE_KEY;
      report(answer.status === 200 && isSame, "the owner's newest request still has its answer");
    } else {
      console.log('info sim.budi never sent an order or a transfer, so no request was looked up');
    }
  } finally {
    await db.close(0);
  }
  console.log(failed === 0 ? 'Restore check passed.' : `Restore check FAILED: ${failed}.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`Restore check stopped: ${error.message}`);
  process.exitCode = 1;
});
