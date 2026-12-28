# Mock Data & Firebase Integration Guide

**BIONS · Guide 3 of 4 · Version 1.2 · 27 December 2026**

**Start locally.** Build a fictional market list and prove that invalid or expired data is rejected. Section 3 runs with Node.js alone. Section 4 adds an isolated Firestore emulator. Sections 5–7 explain the move to shared data and the real TEST backend.

**Who uses this** — Designers, frontend developers, test-data owners and the backend operator. The output is a reviewed dataset, a reproducible scenario and a way to demonstrate that the released app has no mock dependency.

**Scope** — Paper trading with synthetic users and virtual funds. Keep **Simulasi — menggunakan uang virtual** visible on every screen. The application stack is React and React Native in JavaScript, one Node.js and Express API, a separate worker and Oracle. No live broker, bank connection or real transfer is included.

**Before use** — This guide expands the BIONS AWS guide v1.1. It describes a proposed implementation and expected checks. Verify the selected repository commit and `backend/docs/openapi.yaml` before release. No live service, signed build or cloud account has been certified here.

**Companion guides** · [Security Developer Guide](BIONS-Security-Developer-Guide-v1.2.md) · [Deployment & Infrastructure Guide](BIONS-Deployment-and-Infrastructure-Guide-v1.2.md) · [Integration & Security Testing Guide](BIONS-Integration-and-Security-Testing-Guide-v1.2.md)

## Contents

- [1. Decide what to simulate](#1-decide-what-to-simulate)
- [2. Prepare scenarios and owners](#2-prepare-scenarios-and-owners)
- [3. Define a small data contract](#3-define-a-small-data-contract)
- [4. Run Firestore locally](#4-run-firestore-locally)
- [5. Control shared data imports](#5-control-shared-data-imports)
- [6. Reproduce the scenario in Oracle TEST](#6-reproduce-the-scenario-in-oracle-test)
- [7. Switch the clients to the real API](#7-switch-the-clients-to-the-real-api)
- [8. Fixture acceptance and cleanup](#8-fixture-acceptance-and-cleanup)
- [9. Sources](#9-sources)

## 1. Decide what to simulate

A **fixture** is a small, known set of inputs used to reproduce a screen or a test. For BIONS, start with two fictional instruments and known amounts. Use the same story across web, mobile and QA. Move the story into the real application by creating equivalent TEST conditions through supported setup paths.

| Need | Recommended source | Boundary |
| --- | --- | --- |
| Preview a market list or an empty screen | Local, versioned JSON | A labelled lab adapter, separate from deliverable builds |
| Share synthetic display data across the team | Isolated Firestore emulator or a dedicated lab project | A controlled tool exports validated JSON. The BIONS clients never sign into this project. |
| Exercise login, membership and permissions | Real TEST Express service with fictional accounts | Each client creates its own session. Only the backend grants access. |
| Verify balances, holds, orders, receipts and settlement | Dedicated Oracle TEST schema and real worker | Create actions through the approved simulator setup or normal domain operations. Preserve all accounting rules. |
| Complete the savings-goal classroom exercise | A separate classroom Firebase project and identity model | Its owner-scoped CRUD rules and balances are unrelated to the BIONS trading simulator. |
| Release a paper-trading app | Real Express API and its Oracle environment | No runtime fixture provider, automatic fallback, seed route or client switch |

```mermaid
flowchart TD
    A["Synthetic generator"] --> B["Validate and review"]
    B --> C["Local design preview"]
    B --> D["Optional Firestore lab"]
    D --> E["Validate exported JSON"]
    E --> C
    B --> F["Approved scenario description"]
    F --> G["Provision via TEST services"]
    G --> H[("Oracle TEST")]
    H --> J["Verify through Express"]
```

The two paths share expected values. They do not synchronise databases. Never give the Firestore tool Oracle passwords, JWT signing keys, customer credentials or an AWS production role.

## 2. Prepare scenarios and owners

Use separate, disposable workspaces. The aliases below are **test descriptions**. The Firestore collection in this guide contains market display data only.

| Scenario | Setup | Expected outcome | Test link |
| --- | --- | --- | --- |
| Market list | `DEMO` at `5000.00` and `LABX` at `2400.00` | Two items, labelled simulation, consistent IDR format on both screens | F01, F05 |
| Empty and delayed lists | Adapter returns an empty list or delays the response in the lab | Loading, empty and retry states are distinct. Delayed results cannot overwrite another account. | S04, S14 |
| Separate customers | Enrol two synthetic customers, called A and B, with different accounts and runs | Neither user sees the other's orders, receipts, files or support messages | S05, AWS05 |
| Restricted staff | Provision a separate role fixture through approved TEST administration | Only the intended action works. Revocation takes effect. | S03–S05 |
| Reviewed BUY | A has Rp 10.000.000,00 buying power, 1,000 shares at a limit of Rp 5.000,00 and a controlled fee of Rp 7.500,00 | Hold Rp 5.007.500,00. Remaining buying power Rp 4.992.500,00 before any other events. | S06–S08 |
| Partial fill | The TEST matching harness permits 400 of the 1,000 shares to fill | 600 remain before cancellation. Earlier fills survive and settle once. | S10 |
| Uncertain result | A controlled test response is withheld after processing | One intent and one outcome. The client offers `Periksa status`. | S08, S09 |
| Unavailable data | A controlled adapter returns a missing quote or null return metric | Block confirmation on stale prices. Show `Belum tersedia` for the null metric. | S14 |
| Documents | A permitted synthetic file, a blocked scanner response and an unavailable scanner | Only clean, usable, authorised objects can be opened | S12, AWS08 |

Keep test passwords and challenge mailboxes outside the dataset. A provisioner creates bindings for aliases such as A, A1 and RUN1. Test code resolves those bindings at runtime. Do not assume `501`, `901`, `101` or `1001` exist in any environment.

### Before creating the first record

- **Data owner** — Approve the scenario, source, target project, permitted fields, time window and cleanup date. Keep an inventory of versions in use.
- **Fixture author** — Produce deterministic fictional symbols and amounts. Record a release receipt with dataset version, count and checksum. Keep original customer files, screenshots and account histories out of the tool.
- **Reviewer** — Read the intended change and validation output. For a shared write, confirm the target, old and new versions and rollback path.
- **Operator** — Apply the reviewed plan under the environment's limited identity. Record whether anything was created, skipped or rejected.
- **QA** — Check the exported dataset independently. Verify the real API flow in separate sessions and record the evidence.

## 3. Define a small data contract

A single Firestore document represents one tiny market list. Use `fixtures/market-demo-v1` as the document path, then `market-demo-v2` for a correction. Keep each published version immutable. Do not put customer profiles, financial histories, device IDs, email addresses, access keys, uploads or unconstrained text in the document.

| Field | Rule for this example |
| --- | --- |
| `schemaVersion` | Integer 1. Changes to the structure require a reviewed parser change. |
| `datasetId` | `market-demo-v` followed by 1–4 digits with no leading zero. The path ID must match the body. |
| `synthetic` | Boolean `true`. A flag is only a declaration. Generated values and strict fields protect the boundary. |
| `createdAt`, `expiresAt` | Exact UTC ISO timestamps with milliseconds. Validity is at most seven days for this exercise. This is a proposed lab rule. |
| `rows` | Two entries, one each for `DEMO` and `LABX`. The validator sorts these by symbol. |
| `symbol`, `price` | Only approved symbols and positive two-decimal IDR strings within the example limit. No grouping, extra precision or number coercion. |

### Runnable offline example

Create an empty lab directory separate from `frontend/` and `mobile/`. Use the team's tested Node.js 24 runtime. Save the next three JavaScript blocks with the indicated names. They use Node built-ins only. The first step creates a local file with exclusive creation so rerunning cannot overwrite an existing version.

**`fixture.mjs`** validates, normalises and fingerprints one small dataset. The digest lets reviewers compare the same content across exports. It does not authenticate who approved the dataset.

```js
import { createHash } from 'node:crypto'

function need(condition, code) {
  if (!condition) throw new Error(code)
}

function fields(value, names) {
  need(value && typeof value === 'object' && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype, 'OBJECT')
  need(Object.keys(value).length === names.length &&
    names.every(k => Object.hasOwn(value, k)), 'FIELDS')
}

function instant(value) {
  need(typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value), 'TIME')
  const n = Date.parse(value)
  need(Number.isFinite(n) && new Date(n).toISOString() === value, 'TIME')
  return n
}

export function sample(now, version = 1) {
  return {
    schemaVersion: 1,
    datasetId: 'market-demo-v' + version,
    synthetic: true,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 86400000).toISOString(),
    rows: [
      { symbol: 'DEMO', price: '5000.00' },
      { symbol: 'LABX', price: '2400.00' }
    ]
  }
}

export function inspect(input, now = Date.now()) {
  fields(input, ['schemaVersion', 'datasetId', 'synthetic', 'createdAt', 'expiresAt', 'rows'])
  const { schemaVersion, datasetId, synthetic, createdAt, expiresAt } = input
  need(schemaVersion === 1 && synthetic === true, 'SOURCE')
  need(typeof datasetId === 'string' && /^market-demo-v[1-9]\d{0,3}$/.test(datasetId), 'ID')
  const start = instant(createdAt)
  const end = instant(expiresAt)
  need(Number.isFinite(now) && start <= now && now < end &&
    end - start <= 7 * 86400000, 'WINDOW')
  need(Array.isArray(input.rows) && input.rows.length === 2, 'COUNT')
  const seen = new Set()
  const rows = Array.from(input.rows, row => {
    fields(row, ['symbol', 'price'])
    const { symbol, price } = row
    need(['DEMO', 'LABX'].includes(symbol) && !seen.has(symbol), 'SYMBOL')
    seen.add(symbol)
    need(typeof price === 'string' && /^(0|[1-9]\d{0,7})\.\d{2}$/.test(price)
      && BigInt(price.replace('.', '')) > 0n, 'PRICE')
    return { symbol, price }
  }).sort((a, b) => a.symbol < b.symbol ? -1 : 1)
  const data = { schemaVersion, datasetId, synthetic, createdAt, expiresAt, rows }
  const sha256 = createHash('sha256').update(JSON.stringify(data)).digest('hex')
  return { data, sha256 }
}

export function plan(candidate, existing, now = Date.now()) {
  const next = inspect(candidate, now)
  if (existing === null) return { ...next, action: 'CREATE' }
  const old = inspect(existing, now)
  need(old.data.datasetId === next.data.datasetId &&
    old.sha256 === next.sha256, 'VERSION_CONFLICT')
  return { ...next, action: 'NO_CHANGE' }
}
```

**`prepare.mjs`** creates the local candidate. A fixed version plus a new timestamp produces different content. Reuse the same file when retrying. For an intentional revision, supply a new version number.

```js
import { writeFileSync } from 'node:fs'
import { sample, inspect } from './fixture.mjs'

const version = process.argv[2] ?? '1'
if (!/^[1-9]\d{0,3}$/.test(version)) throw new Error('VERSION')
const { data, sha256 } = inspect(sample(Date.now(), Number(version)))
writeFileSync(data.datasetId + '.json', JSON.stringify(data, null, 2) + '\n',
  { flag: 'wx', mode: 0o600 })
console.log({ dataset: data.datasetId, count: data.rows.length, sha256 })
```

**`fixture.test.mjs`** proves the offline checks with a fixed test clock. Never use the fixed clock in a real import. The importer must check validity again immediately before applying.

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { sample, inspect, plan } from './fixture.mjs'

const now = Date.UTC(2026, 11, 27, 8)
test('first use creates and identical replay changes nothing', () => {
  const x = sample(now)
  assert.equal(plan(x, null, now).action, 'CREATE')
  const y = structuredClone(x)
  y.rows.reverse()
  assert.equal(plan(x, y, now).action, 'NO_CHANGE')
})
test('changed content cannot silently reuse a version', () => {
  const x = sample(now)
  x.rows[0].price = '5100.00'
  assert.throws(() => plan(x, sample(now), now), /VERSION_CONFLICT/)
})
for (const [name, change] of [
  ['unapproved field', x => { x.rows[0].contact = 'forbidden' }],
  ['duplicate symbol', x => { x.rows[1].symbol = 'DEMO' }],
  ['ambiguous price', x => { x.rows[0].price = '5.000' }],
  ['zero price', x => { x.rows[0].price = '0.00' }],
  ['numeric price', x => { x.rows[0].price = 5000 }],
  ['expired at boundary', x => { x.expiresAt = new Date(now).toISOString() }],
  ['invalid time', x => { x.createdAt = 'yesterday' }],
  ['missing row', x => { x.rows.pop() }],
  ['wrong source', x => { x.synthetic = false }]
]) {
  test('reject ' + name, () => {
    const x = sample(now)
    change(x)
    assert.throws(() => inspect(x, now))
  })
}
```

```bash
node --test fixture.test.mjs
node prepare.mjs 1
```

The expected outcome is 11 passing local tests and a new `market-demo-v1.json` containing two rows. The digest changes with the dataset timestamps. The illustrative clocks and prices support a training scenario. They must never be used to establish a current market price. A repeated invocation of `prepare.mjs 1` should stop with `EEXIST`. An import replay uses the existing JSON file instead.

## 4. Run Firestore locally

Use this optional path when the team needs to practise publishing, exporting and validating shared fixtures. The offline tests in section 3 require no Firebase installation. These examples deliberately write only to a loopback emulator with project ID `demo-bions-fixtures`.

### Set up the lab

Use a clean lab directory, the recommended Java runtime for your chosen Firebase CLI, and matching SDK versions. Review the installed versions, record the Java and Node versions and commit the lab lockfile. For a fresh directory only, install the tools as development dependencies.

```bash
npm init -y
npm install --save-dev --save-exact firebase firebase-admin firebase-tools @firebase/rules-unit-testing
java -version
npx firebase --version
```

For subsequent runs install from the approved lockfile with `npm ci`. Keep the dependencies and output JSON out of the product packages. The first emulator start may download a runtime.

**`firebase.json`**

```json
{
  "firestore": { "rules": "firestore.rules" },
  "emulators": {
    "firestore": { "host": "127.0.0.1", "port": 8080 },
    "ui": { "enabled": false }
  }
}
```

**`firestore.rules`** for the dedicated export-only lab. Every client read and write is denied. Admin access is controlled separately. Do not install these rules over a classroom app that needs per-user CRUD.

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

### Preview, apply and read back

Save **`lab.mjs`** beside `fixture.mjs`. It expects a trusted, locally generated JSON file. The command checks the emulator address before loading the Admin SDK. It refuses ambient credential files and unexpected project settings. Use a dedicated process without real cloud credentials.

```js
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { inspect, plan } from './fixture.mjs'

const projectId = 'demo-bions-fixtures'
const env = process.env
if (env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080' ||
    env.GOOGLE_APPLICATION_CREDENTIALS ||
    [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].some(p => p && p !== projectId)) {
  throw new Error('EMULATOR_ONLY')
}
const [mode, id, approved] = process.argv.slice(2)
if (!['plan', 'apply', 'export'].includes(mode) || !/^market-demo-v[1-9]\d{0,3}$/.test(id ?? '')) {
  throw new Error('USAGE')
}
const file = id + '.json'
if (statSync(file).size > 16384) throw new Error('FILE_SIZE')
const input = JSON.parse(readFileSync(file, 'utf8'))
const candidate = inspect(input)
if (candidate.data.datasetId !== id) throw new Error('PATH_ID')
if (mode !== 'plan' && approved !== candidate.sha256) throw new Error('APPROVAL_MISMATCH')

const { initializeApp, deleteApp } = await import('firebase-admin/app')
const { getFirestore } = await import('firebase-admin/firestore')
const app = initializeApp({ projectId })
try {
  const ref = getFirestore(app).collection('fixtures').doc(id)
  const before = await ref.get()
  const p = plan(input, before.exists ? before.data() : null)
  if (mode === 'apply') {
    if (p.action === 'CREATE') await ref.create(p.data)
    const after = await ref.get()
    if (!after.exists || inspect(after.data()).sha256 !== approved) {
      throw new Error('READBACK_FAILED')
    }
  }
  if (mode === 'export') {
    if (!before.exists || p.action !== 'NO_CHANGE') throw new Error('EXPORT_MISMATCH')
    const verified = inspect(before.data())
    if (verified.sha256 !== approved) throw new Error('DIGEST')
    writeFileSync(id + '.preview.json', JSON.stringify(verified.data, null, 2) + '\n',
      { flag: 'wx', mode: 0o600 })
  }
  console.log({ projectId, id, mode, action: p.action, count: p.data.rows.length, digest: p.sha256 })
} finally {
  await deleteApp(app)
}
```

Start the emulator in one terminal. Leave it running through preview, verification and replay.

```bash
npx firebase emulators:start --only firestore --project demo-bions-fixtures
```

In another Bash terminal in the same lab directory, set the exact local address. Use a fresh shell with no real project credentials. In PowerShell, use `$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"` for the environment assignment.

```bash
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
node lab.mjs plan market-demo-v1
```

Review the target, count, timestamps and checksum with the reviewer. Supply the full approved checksum in `APPROVED_DIGEST` in that same terminal. Supplying a digest checks the selected file. It does not replace reviewer identity or IAM permissions.

```bash
node lab.mjs apply market-demo-v1 "$APPROVED_DIGEST"
node lab.mjs plan market-demo-v1
node lab.mjs export market-demo-v1 "$APPROVED_DIGEST"
```

The first application should create one document and verify the re-read. A later plan should say `NO_CHANGE`. If another operator creates the document between read and create, the create-only call fails. Re-read and compare before continuing. Never replace the existing version on conflict. When the emulator exits, assume its data is disposable.

The export reads the emulator document again in a new process, checks it against the local candidate and approved digest, and creates `market-demo-v1.preview.json`. Read this file only in the labelled design lab. Use `rows` for the two market cards. Recheck expiry on load. An existing export is never overwritten. Keep an approved copy before intentionally retiring an earlier version.

### Verify the client boundary

Save **`rules.test.mjs`**. Run `node --test rules.test.mjs` with the same loopback address and emulator running. Both contexts must be denied by the complete lab rules. This example explicitly checks permission errors so that an unavailable emulator cannot count as a successful denial.

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDocFromServer, setDoc } from 'firebase/firestore'

test('export-only fixtures refuse client reads and writes', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080')
  const env = await initializeTestEnvironment({
    projectId: 'demo-bions-fixtures',
    firestore: { host: '127.0.0.1', port: 8080,
      rules: readFileSync('firestore.rules', 'utf8') }
  })
  try {
    for (const user of [env.unauthenticatedContext(), env.authenticatedContext('lab-a')]) {
      const db = user.firestore()
      const ref = doc(db, 'fixtures/market-demo-v1')
      const forbidden = e => e.code === 'permission-denied'
      await assert.rejects(getDocFromServer(ref), forbidden)
      await assert.rejects(setDoc(doc(db, 'fixtures/rule-check'), { synthetic: true }), forbidden)
    }
  } finally {
    await env.cleanup()
  }
})
```

A green emulator test only covers local rules. Firestore server clients bypass these rules and use IAM in a hosted project. Test real sandbox permissions separately. Never run the rules test against the product, a shared live database or the classroom CRUD project.

## 5. Control shared data imports

### Three different operations

| Operation | Who owns it | What may cross the boundary |
| --- | --- | --- |
| Local lab to optional shared Firebase project | Fixture publisher | A reviewed synthetic market document with an unused version |
| Firestore to local UI preview | Read-only exporter | Revalidated, allowlisted display rows and a manifest |
| Scenario to Express and Oracle TEST | Backend test provisioner | An approved scenario description, reference data supported by the existing seeder and normal simulator commands |

**Hosted Firebase is optional.** Keep separate project IDs and IAM identities. The emulator program intentionally cannot target the hosted project. Do not remove its safety checks. Implement a separate restricted publisher only when sharing is needed. Use workload identity or another approved short-lived credential mechanism. A backend service credential never belongs in the phone or browser.

### Publication procedure

1. Approve the exact project ID, database name and document key. Limit the shared project to synthetic fixtures. Record the identity doing the work and the reviewer.
2. Validate the full source in a trusted process using `inspect`. Reject unapproved values, duplicate JSON properties at ingestion and files outside the format. The local example assumes generator-produced input. For external submissions use a parser that detects duplicate keys before ordinary JSON parsing.
3. Fetch the current document under an authorised identity. Compute a plan with counts for create, unchanged and blocked. Reject a batch if even one required row fails. Obtain approval against the reviewed manifest and target. Do not treat a filename alone as approval.
4. On application, read again, confirm the same digest and enforce a create-only operation. For several documents, keep each version isolated until all documents pass revalidation. A dedicated approved release manifest selects which complete version the exporter may use.
5. Read back every document by name and compare its validated digest and row count. On partial completion, leave the version unpublished. For a retry, verify earlier writes and create only missing approved entries. A content change needs a new version.
6. Export using a separately authorised read-only identity. Select an approved dataset ID, verify timestamps and checksum again, then write only the reviewed fields to local JSON outside the product bundle. Test that the exporter cannot write.
7. Retire a faulty version by selecting a previous, still-valid approved export, or generate a new version. Remove temporary downloads and access when the lab closes. An application expiry check prevents new use. It does not physically delete data. Verify cleanup in the actual project.

The small JSON file here is an application fixture format. Firebase emulator snapshots and managed Firestore backups have their own formats. Do not pass this JSON to a database restore command.

### Example approval record

| Field | What the team records |
| --- | --- |
| Source and destination | Named lab, environment, database, collection and document ID |
| Approval | Reviewer, approval time, change ticket and allowed execution window |
| Dataset | Schema version, dataset version, generator commit, SHA-256 and exact count |
| Plan | Created, unchanged, blocked and removal counts. No automatic removal. |
| Verification | Re-read count and checksum, validation results and selected active version |
| Recovery | Previous version, recovery owner, expiry date and actual cleanup evidence |

## 6. Reproduce the scenario in Oracle TEST

The simulation backend already owns account creation, fees and journals. A JSON price snapshot cannot safely reproduce those business records. Use a dedicated TEST provisioning role and the selected backend revision's documented fixture tools. If an operation is missing, record the scenario as blocked and add a reviewed TEST-only setup path. Keep it inaccessible to deployed product users.

| Step | Controlled action | Verify before moving on |
| --- | --- | --- |
| Identify | Confirm the AWS TEST account, approved RDS endpoint, schema and `BIONS_ENV=TEST` in the provisioner. Use restricted credentials. | The target identity independently matches the release record. Wrong or missing targets stop before any write. |
| Prepare | Start a fresh disposable schema for CI or reserve a unique scenario namespace inside an approved TEST environment. Check current constraints, calendar, tick rules, fees and worker state. | No overlap with another test or real identity. The status of pending work is understood. |
| Enrol | Create synthetic A and B using approved enrolment. Complete verification, policy and onboarding through the documented flow. | The returned customer, account and run identifiers are bound to the correct aliases. |
| Establish funds | Use the simulator's permitted initial allocation or authorised virtual top-up. Record keys and receipts privately. | The server reports the intended buying power exactly once. Do not add a second allocation on retry. |
| Select instrument | Map `DEMO` to a controlled TEST instrument using the approved seed configuration. Check session and quote freshness. | The environment accepts the required lot size and price. If this is not possible, change the test plan or report it blocked. |
| Exercise | Submit through the real order endpoint using one reviewed intent and key. Let the worker process the controlled scenario. | One order and one corresponding hold. The same ID and version can be checked on both clients. |
| Reconcile | Check the receipt, order history, cash and shares. Run `npm run check:data` against the isolated target. | The ledger balances, intended holds agree, earlier fills are preserved and no unresolved operation is silently discarded. |
| Retire | Use the supported close/reset flow or discard a dedicated disposable schema through the approved CI lifecycle. | No orphan documents or outstanding obligations. A reset preserves history. Keep the approved test record. |

### Worked calculation

For the controlled BUY story, use exact IDR strings on the wire and integer sen for arithmetic. The example fee belongs to this scenario. The product always uses the applicable server fee schedule.

| Input or result | Canonical IDR | Calculation |
| --- | ---: | --- |
| Starting buying power | `10000000.00` | Controlled initial value |
| Gross value | `5000000.00` | 1,000 × 5,000.00 |
| Estimated fee | `7500.00` | Agreed fixture fee |
| Reserved amount | `5007500.00` | Gross plus fee |
| Remaining buying power | `4992500.00` | Starting amount less hold |

Pause the scenario before fills if the test must observe that exact hold. A live worker may advance the order before the browser refreshes. Compare the **same version** or the historical receipt. Never manipulate the current ledger to make a screenshot match.

## 7. Switch the clients to the real API

- In the lab use a separate entry point with an obvious fixture label. In the deployed builds select the API implementation at build time. A missing or unknown configuration must stop the affected build or feature.
- For the browser use `VITE_API_BASE_URL=/api/v1`. The signed phone preview uses `EXPO_PUBLIC_API_URL=https://trade-test.example.com/api/v1` with the approved hostname. Both use the same Express contract. Keep the Firebase Admin SDK and lab dependencies out of the release graph.
- Remove mock-only navigation and debugging controls. Check bundle contents, source maps, packaged assets, network destinations and build environments. Never let a URL parameter or local preference switch the product into fixture mode.
- Clear old fixture caches during the transition. Keep legitimate unresolved API receipt references isolated by owner and run. Do not blindly clear pending real requests during upgrades.
- First disconnect Firebase while the API is healthy. Login, reads and paper orders must still work. Then simulate API unavailability in TEST. Both clients explain the outage, preserve safe recovery and refuse new disconnected trades.
- Sign off only after a second device independently reads the newly created TEST order. A matching mock card on both devices is insufficient.

## 8. Fixture acceptance and cleanup

| ID | Exercise | Required evidence |
| --- | --- | --- |
| F01 | Generate a fresh market list and validate twice at the same clock. | The approved two symbols, exact strings, schema version, count and repeatable digest agree. |
| F02 | Check malformed prices, unknown fields, expiry, duplicate symbols and wrong source. | Validation stops before any write. Record the safe reason and unchanged destination count. |
| F03 | Plan, create, re-read, replay the identical version, then change a price under the same version. | One immutable document, matching readback, unchanged replay and a blocked conflict. |
| F04 | Check the wrong target and missing approval. Exercise client rules in the emulator and check the hosted reader role if used. | No write on a mismatch. Anonymous and signed-in app clients are denied. A hosted exporter can read only its assigned scope and cannot publish. |
| F05 | Re-export an approved version and compare it with the manifest. Check both labelled previews. | Digest, row count, currency strings and order match. No customer or session fields. |
| F06 | Provision the corresponding scenario through isolated TEST setup. Repeat provisioning with the same scenario reference. | Correct alias bindings. No duplicate account, initial allocation or hold. Data checks pass. |
| F07 | Run with Firebase unavailable, then simulate an unavailable Express API. | The real build has no Firebase dependency. A failed API cannot produce mock balances or a queued trade. |
| F08 | Retire a dataset and exercise the documented recovery procedure. | Old fixture selection is disabled, temporary exports are removed, outstanding API requests remain recoverable and cleanup is recorded. |

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| `EMULATOR_ONLY` | Use the exact loopback host without a scheme. Check that the terminal is dedicated to the demo project. Never point the lab script at cloud credentials. |
| `WINDOW` | Check the machine clock and the validity interval. Generate a new approved version if expired. |
| `VERSION_CONFLICT` | The stored version or content differs. Preserve both receipts and review the discrepancy. |
| `APPROVAL_MISMATCH` | Compare the reviewed file digest and target ID. Regenerate the plan if the content changed. |
| A client read is denied | Expected for the export-only lab. The product has no direct Firestore read permission. |
| The UI total differs from the fixture | Compare account, run, version, quote, fee rule and fill timing. Use Oracle's answer. Correct the scenario and preserve the ledger. |

## 9. Sources

- Project sources include the BIONS AWS guide v1.1 sections 6–7, frontend guide v1.5 sections 8–14 and mobile guide v1.3 sections 7–10 and 14.
- Firebase documentation on [project separation](https://firebase.google.com/docs/projects/dev-workflows/general-best-practices), [Firestore emulator connections](https://firebase.google.com/docs/emulator-suite/connect_firestore), [Emulator Suite configuration](https://firebase.google.com/docs/emulator-suite/install_and_configure) and [rules tests](https://firebase.google.com/docs/rules/unit-tests).
- Google guidance on [Firestore client rules and server IAM](https://firebase.google.com/docs/firestore/security/get-started), [Admin SDK setup](https://firebase.google.com/docs/admin/setup), [create-only document writes](https://cloud.google.com/nodejs/docs/reference/firestore/latest/firestore/documentreference), [transactions](https://firebase.google.com/docs/firestore/manage-data/transactions) and [managed imports and exports](https://firebase.google.com/docs/firestore/manage-data/export-import).
