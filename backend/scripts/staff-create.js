/**
 * `npm run staff:create -- --username ops.ani --email ops.ani@bions.test --role TRADING_OPS --reason "First operator for the demo"`
 * (add `--role` again for more roles, `--expires 2027-06-30` for the last day the roles work, and
 * `--approval <ticket>` when you have one).
 *
 * Creates one staff user with its roles and an audit record (developer guide D17: staff are
 * provisioned on purpose, never seeded). Use it after building a database with only the reference
 * data (`npm run db:build -- --yes --reference`), or to add an operator to DEV or TEST.
 *
 * The password:
 * - is read from the STAFF_PASSWORD environment variable when it is set, or else asked for twice
 *   on the terminal without showing what you type;
 * - must pass the same rules as customer passwords (PASSWORD_MIN_LENGTH, at most 72 bytes);
 * - is stored only as a bcrypt hash and is never printed or written to the audit record.
 *
 * Safety:
 * - With NODE_ENV=production (always so in PAPER_PROD) it runs only with `--approval`: the ticket or decision
 *   that allows this person. It is stored with every role and in the audit record. This is also how the
 *   first ADMIN of a new PAPER_PROD database is made; no API route gives a role.
 * - Without `--expires` the roles never end by themselves; the script says so.
 * - Refuses an existing username (it never changes an existing user).
 * - The e-mail address is required: every staff sign-in sends a one-time code there (slice E1).
 */
import { randomUUID } from 'node:crypto';
import { userInfo } from 'node:os';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { loadConfig } from '../src/config.js';
import { createDatabase } from '../src/db/oracle.js';
import { createPasswordService } from '../src/modules/identity/passwords.js';
import { createStaffProvisioning, staffGrantTerms } from '../src/modules/identity/staffProvisioning.js';
import { auditRepository } from '../src/modules/ops/audit.repository.js';
import { createSilentLogger } from '../src/shared/logger.js';
import { toDbTimestamp } from '../src/shared/time.js';

const provisionStaffUser = createStaffProvisioning({ auditRepository });

/** Asks a question on the terminal and hides the answer (no echo). */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    // readline echoes every key through _writeToOutput; print only the question itself.
    rl._writeToOutput = (text) => {
      if (text.startsWith(question)) process.stdout.write(question);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function readPassword() {
  if (process.env.STAFF_PASSWORD) return process.env.STAFF_PASSWORD;
  if (!process.stdin.isTTY) {
    throw new Error('Set STAFF_PASSWORD for this one command, or run the script in a terminal to type the password.');
  }
  const first = await askHidden('Password for the new staff user: ');
  const second = await askHidden('Type it again: ');
  if (first !== second) throw new Error('The two passwords are different. Nothing was created.');
  return first;
}

async function main() {
  const { values } = parseArgs({
    options: {
      username: { type: 'string' },
      role: { type: 'string', multiple: true },
      email: { type: 'string' },
      reason: { type: 'string' },
      approval: { type: 'string' },
      expires: { type: 'string' },
    },
  });
  if (!values.username || !values.email || !values.role?.length || !values.reason) {
    throw new Error('Usage: npm run staff:create -- --username <name> --email <e-mail> --role <ROLE> [--role <ROLE>] --reason "<why>" [--approval <ticket>] [--expires <YYYY-MM-DD>]');
  }

  const config = loadConfig(process.env);
  const terms = staffGrantTerms({ isProduction: config.isProduction, approval: values.approval, expires: values.expires, now: new Date() });
  if (!terms.expiresAt) console.warn('Warning: no --expires <YYYY-MM-DD>, so these roles never end by themselves.');

  const passwords = createPasswordService({ cost: config.auth.bcryptCost, minLength: config.auth.passwordMinLength });
  const password = await readPassword();
  try {
    passwords.checkPolicy(password);
  } catch {
    throw new Error(`The password must have at least ${config.auth.passwordMinLength} characters and at most 72 bytes. Nothing was created.`);
  }
  const passwordHash = await passwords.hash(password);

  const db = await createDatabase(config.db, createSilentLogger());
  try {
    const result = await db.withTransaction((connection) =>
      provisionStaffUser(connection, {
        username: values.username,
        email: values.email,
        passwordHash,
        roleCodes: values.role.flatMap((role) => role.split(',')),
        reason: values.reason,
        ...terms,
        now: toDbTimestamp(new Date()),
        correlationId: `staff-create-${randomUUID()}`,
        operator: userInfo().username,
      }),
    );
    console.log(`Staff user ${values.username.trim().toLowerCase()} created in ${config.db.user} (${config.bionsEnv}): user id ${result.userId}, roles ${result.roles.join(', ')}, audit record ${result.auditEventId}.`);
    console.log('Every staff sign-in e-mails a one-time code to that address (Mailpit in DEV: http://localhost:8025).');
  } finally {
    await db.close(0);
  }
}

main().catch((error) => {
  console.error(`staff:create failed: ${error.message}`);
  process.exitCode = 1;
});
