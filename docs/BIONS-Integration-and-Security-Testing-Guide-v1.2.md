# Integration & Security Testing Guide

**BIONS · Guide 4 of 4 · Version 1.2 · 27 December 2026**

**Release question** — Can one customer place a simulated order on the phone, recover from a lost reply and see the same result in the browser while another customer remains isolated? Use section 3 to run the journeys and [section 4](#4-acceptance-register) to record all 34 checks.

**Who uses this** — QA, developers and release reviewers. The output is an evidence pack and a clear decision to proceed, limit the demo or hold the release. The optional JavaScript checker in section 5 checks completeness, while an independent reviewer decides whether the evidence is sufficient.

**Scope** — Paper trading with synthetic users and virtual funds. Keep **Simulasi — menggunakan uang virtual** visible on every screen. The application stack is React and React Native in JavaScript, one Node.js and Express API, a separate worker and Oracle. No live broker, bank connection or real transfer is included.

**Before use** — This guide expands the BIONS AWS guide v1.1. It describes a proposed implementation and expected checks. Verify the selected repository commit and `backend/docs/openapi.yaml` before release. No live service, signed build or cloud account has been certified here.

**Companion guides** · [Security Developer Guide](BIONS-Security-Developer-Guide-v1.2.md) · [Deployment & Infrastructure Guide](BIONS-Deployment-and-Infrastructure-Guide-v1.2.md) · [Mock Data & Firebase Integration Guide](BIONS-Mock-Data-and-Firebase-Integration-Guide-v1.2.md)

## Contents

- [1. What counts as evidence](#1-what-counts-as-evidence)
- [2. Prepare the run](#2-prepare-the-run)
- [3. Execute the critical journeys](#3-execute-the-critical-journeys)
- [4. Acceptance register](#4-acceptance-register)
- [5. Record results and decide whether to release](#5-record-results-and-decide-whether-to-release)
- [6. Handoff and triage](#6-handoff-and-triage)
- [7. References](#7-references)

## 1. What counts as evidence

A correct browser screenshot cannot establish that there is only one hold in Oracle. A database test cannot establish that an interrupted phone displays an honest status. Keep both observations for each critical flow. The 16 application checks and 10 AWS checks retain their IDs from the combined guide. The eight F checks cover the fixture lifecycle.

| Test layer | Typical tool or method | What this layer proves | What still needs another layer |
| --- | --- | --- | --- |
| Shared JavaScript | Node test runner, project Jest or Vitest suites | Money parsing, response projection, status mapping and deterministic fixtures | Real permissions, storage and persistence |
| Express service | Project API tests with Jest and Supertest | Validation, access decisions, envelope shape, business rejection and safe logs | Oracle constraints, locks and real commits |
| Contract | Versioned OpenAPI plus Bruno against the candidate service | The agreed paths, required headers, response schemas and status codes | Mixed-device behaviour and stable accounting |
| Oracle and worker | Isolated schema, real worker, controlled test clock and data checks | Holds, uniqueness, journal balance, settlement, job recovery and query scoping | What a user sees |
| Browser | React component tests and configured Playwright journeys | Navigation, focus, form behaviour, cookies, redirects, private caching and reload | Native permissions and secure storage |
| Mobile | React Native component tests, Expo checks and signed device runs | Device lifecycle, sign-in, privacy, restoration and networking | Cross-device server consistency |
| Firebase lab | Offline fixture tests, Emulator Suite and sandbox IAM checks when applicable | Import rules, fixture separation and export integrity | Real BIONS login, order or balance correctness |
| Hosted TEST | AWS inventory, CloudWatch, controlled smoke testing and isolated restore | Final routing, release identity, alarm delivery and operational recovery | Regulatory approval or absolute security |

### Safety and scope

- Use owned, isolated TEST infrastructure, synthetic records and agreed functional test harnesses. Run failure exercises only in disposable or dedicated windows. Stop immediately if the identity, schema or target is ambiguous.
- Keep production credentials, live trading and real customer data out of tests. Use synthetic mailboxes. Do not enable public test switches or connect a failure harness to a live customer service.
- Use documented unit and integration fixtures for negative access, throttling and file-state checks. No external target discovery, real-account login attempts or production load generation is needed.
- Record each supported browser, OS and device separately. A missing iPhone or unavailable scanner means that coverage is incomplete. An available Android run does not fill that gap.
- The guide defines expected results. Record observed results against the actual candidate. Never pre-fill passes from the older backend summary.

## 2. Prepare the run

### Freeze the candidate

1. Assign a run label such as `TEST-R17`. Record backend, web, mobile and shared package revisions, OpenAPI checksum, schema revision, ECR digest, web object version, app build IDs, distribution revision and network environment.
2. Verify the AWS TEST account and approved Oracle target. Check `NODE_ENV=production` with `BIONS_ENV=TEST` on the hosted system. Isolate the database used for destructive test setup from the shared demo. Verify CI cannot reach PAPER_PROD.
3. Assign an operator and an independent reviewer. Confirm the test clock, market calendar, fee schedule, settlement day, initial balances, worker controls and reset path. Time in logs is UTC. Exchange time is Asia/Jakarta.
4. Inspect the exact `backend/docs/openapi.yaml` and the package scripts. Record how web cookies and mobile credential bodies differ. Resolve native installation-key encoding and refresh/logout formats before claiming native session recovery.
5. Capture a redacted starting snapshot with the selected account/run, available cash, holdings, open orders, queued jobs and reference time. Run the baseline checks before changing anything.

### Prepare four actors

| Alias | State | Purpose |
| --- | --- | --- |
| A | Verified synthetic customer, active account A1, current run R1, known virtual buying power | Browser and phone share the customer and run but use separate sessions. |
| B | Different synthetic customer B1 with a private order, document and case | Confirm data separation and stale-session cleanup. |
| STAFF | Named limited role with a test-only grant and known expiry | Confirm permitted actions, denials and revocation. |
| OP | Restricted test operator with access to approved monitoring, job controls and redacted database assertions | Verify server effects and restore the test environment. |

Resolve actual IDs at setup. Example IDs in this guide are never target selectors. Provision new namespaces for concurrent CI jobs. Keep fixture bindings and session material out of screenshots.

### Run the suites

Run from a clean checkout. Check the active README and scripts first. The names below reflect the project guides. If the repository uses another name, document the equivalent command and its real assertions. Do not replace a missing test with a successful empty script.

```bash
set -eu
git rev-parse HEAD
test -r backend/docs/openapi.yaml
sha256sum backend/docs/openapi.yaml
(
  cd backend
  npm ci
  npm run lint
  npm run check:openapi
  npm run test:unit
  npm run test:api
)
(
  cd frontend
  npm ci
  npm run lint
  npm run test:run
  npm run build
)
(
  cd mobile
  npm ci
  npx expo install --check
  npx expo-doctor
  npm run test:jest
)
```

The following job needs a disposable Oracle target, an available scanner, a running candidate API image and its configured contract collection. Ensure that the test framework and Bruno use the intended namespaces. Start the worker at the scenario's specified point. Keep scanner and Oracle tests required.

```bash
set -eu
cd backend
export INTEGRATION_REQUIRED=true
npm run test:integration
npm run test:contract
npm run check:data
```

Run the configured browser journey suite separately. Use accessible role or label selectors and wait for visible state changes. Prefer explicit job-completion conditions with a deadline over arbitrary sleeps. Run at least one signed phone build with Metro stopped. Inspect skipped-test counts, flaky retries and the actual assertions before accepting the CI result.

## 3. Execute the critical journeys

### A. Sign in, revoke and switch identities

**Covers S02–S05, S13 and AWS05.**

1. Start with no active session. A signs in on the website. The browser sends `clientType: "WEB"` without a device key. A new device can receive `202 CODE_REQUIRED`. Until verification succeeds no account data may appear.
2. Use the controlled inbox to complete the verification. Inspect flags and paths without retaining secret values. Both browser cookies should be HttpOnly, Secure on hosted HTTPS, SameSite Strict and scoped to `/api/v1/auth`. A refresh uses the cookie and `{}`. The browser JSON must not include a refresh token.
3. Sign in separately on the phone with `clientType: "MOBILE"` and the documented installation identity. Verify the refresh credential uses secure storage. Confirm that only the expected sessions are present.
4. Arrange a deterministic refresh in two browser tabs. Log out during a refresh and return to the old tab. Assert that a late reply never restores private data. Verify the old session is invalid on the server.
5. Revoke the phone from the authorised session management flow. Cold-start and resume it. Verify no restored access, no background balance preview and no automatic device-key replacement.
6. Switch to B while a controlled response for A is pending. Release the delayed response. Check the UI, query cache, Back navigation, accessible labels and saved state for A's data. Recheck the staff role after a controlled revocation.
7. Reset only the test sessions. Confirm the next run starts anonymous. A failed verification email or code must never turn into a successful login.

### B. Place one BUY and find it on the other device

**Covers S06, S07, S10 and F06.**

| Checkpoint | Action | Independent observation |
| --- | --- | --- |
| Start | Log A into web and phone with R1 selected. Reserve a controlled quote and fee rule. | Both clients agree on account, run and as-of time. Buying power begins at `10000000.00`. |
| Review | Choose 1,000 shares, `BUY`, `LIMIT`, `DAY`, limit `5000.00`. | The estimated gross is `5000000.00`. The example fee is `7500.00`. The total is `5007500.00`. Changing quantity requires another review. |
| Confirm once | Use the phone to submit `POST /api/v1/orders`. The client generates one UUID key for the frozen request. | The visible pending state begins promptly. Measure first feedback separately from API time. The UX target is under 400 ms. |
| Receipt | Hold matching at the approved TEST boundary for this assertion. | The controlled `201 PENDING_ACK` response represents acceptance. Exactly one corresponding order and one cash reservation exist. Remaining buying power is `4992500.00`. |
| Read on web | Refresh Orders on the same account and run. | Compare the same order ID and version. Verify quantity, price, state, holds and remaining shares from the server. |
| Partial fill | Release a controlled fill of 400 shares. Refresh both clients. | The order is partially filled. 600 shares remain. Compare fees and hold release with the active rule version. |
| Cancel | Submit a new cancellation intent with the last reviewed version where supported. | Only the 600 outstanding shares can be cancelled. Earlier fills remain. On a version conflict reload and require a fresh decision. |
| Settle | Advance the isolated test clock according to the recorded settlement calendar. Run the settlement job twice in the harness. | Each eligible fill settles exactly once. Existing journals remain immutable. Re-run data checks. |

If the worker advances before a read, compare the historical receipt to the expected original state and compare the live clients at the same current version. Do not force a success by comparing different points in time.

**Repeat the boundary cases.** Use separate runs for an unaffordable BUY, a SELL above settled available shares, a stale quote, a closed run and an already finished cancellation. Confirm the documented rejection and zero unintended changes. Test a permitted virtual transfer and a reset blocked by outstanding obligations. Confirm server history is preserved after an allowed reset.

### C. Distinguish a lost response from an uncertain database commit

**Covers S07–S09.** Use the original owner, operation and key. No automatic mutation replay is permitted. In the evidence file replace the raw key with a surrogate such as `INTENT-A1`.

| Exercise | Controlled arrangement | Required outcome |
| --- | --- | --- |
| Same key and body | The integration harness invokes the same finalised command twice. | A single business effect and the original result. A second request may record safe diagnostics. |
| Same key, changed body | The test calls the idempotency service with a changed quantity after the first command. | Explicit conflict. The first record and reservation remain unchanged. |
| Lost reply after known commit, S08 | The test adapter withholds the response after the server has completed the write. | The phone shows `Hasil belum diketahui` and `Periksa status`. Confirm that no second submission occurs. |
| Receipt not yet visible | The fixture returns `404 REQUEST_NOT_FOUND` before the completed receipt. | Status checking remains available. The UI cannot treat a missing receipt as proof of failure. |
| Stored rejection | The receipt lookup itself succeeds but the stored original outcome is rejected. | Render the rejection. Do not create a success message from the lookup's HTTP code. |
| Oracle outcome unresolved, S09 | Run an approved isolated Oracle integration exercise with independent database observations for both committed and uncommitted branches. | The backend reconciles the real persistent outcome without duplicate effects. If the exercise is unavailable, record `BLOCKED` and keep D04 open. |

**Recovery sequence**

1. Check `GET /api/v1/requests/{idempotencyKey}?operation=PLACE_ORDER`. For other intents use their exact operation, including `CANCEL_ORDER`, `TOP_UP`, `WITHDRAW`, `RESET_RUN` or `OPEN_ACCOUNT`.
2. Evaluate `outcome`, `httpStatus`, `response`, `resourceType`, `resourceKey` and `completedAt` against the actual contract. If inconsistent, show uncertainty and stop automated retries after the agreed bound.
3. If the original write succeeded, fetch the current resource and compare its version, run, order, reservations and journal facts with independent server observations. An original receipt can legitimately be older.
4. For an explicitly reconciled no-commit branch, verify there is no corresponding order, hold or posted journal. Require the server's authoritative decision before permitting a new action. A UI-only test cannot establish that evidence.
5. Restore the normal transport and clock. Confirm the harness is absent from deployed release routes.

### D. Observe worker recovery and AWS behaviour

**Covers S11, S12, S14–S16 and AWS01–AWS10.**

- Run the recovery exercise in an isolated environment under the operator's control. Capture a baseline heartbeat, due task ID alias, outstanding queue age and count of effects. Stop only the disposable worker. A healthy API must not conceal a missed worker heartbeat. Resume the worker and verify one completed effect after lease recovery.
- Use normal, blocked and unavailable scanner fixtures. A `202` upload remains private while processing. Test the authorisation decision again on download. Generated documents must survive a planned restart with the correct EBS volume.
- Through the final site hostname, compare the React route `/app/orders/1001` with a missing static file and an unknown API path. Only the UI route should receive the shell. Verify CloudFront behaviour, the ALB host rule, the actual forwarding path, cookie flags and no shared private cache.
- Take Firebase out of the TEST network path. There should be no product dependency on it. Simulate an API outage through a controlled test adapter. Confirm the app blocks disconnected trading and never displays synthetic success.
- Rehearse web rollback with previous assets and HTML, then the compatible ECR digest. In a separate recovery exercise restore Oracle and the matching file set in isolation. Suppress outbound messages, reconcile, then resume one controlled worker. Compare actual data loss and outage duration with approved targets.
- Finish by recording simulator health, clock state, database invariant checks, signed phone build identity and outstanding defects. Remove transient access once the approved run ends.

## 4. Acceptance register

### Application and security checks

Run the high-risk scenarios in isolated TEST using synthetic accounts and approved test controls. Use server-side assertions as well as screenshots. Never enable a public failure-injection route.

| ID | Owner | Exercise | Pass condition |
| --- | --- | --- | --- |
| S01 | Release | Match the repository, image, web build, phone build and target database. | All point to the approved TEST environment. No lab fallback or secret is present in a client bundle. |
| S02 | Web | Open a nested route, a missing static asset and an unknown API route. Check TLS, headers, cookie flags and cache behaviour. | The UI loads over HTTPS. Errors stay errors. Private replies are never cached. |
| S03 | Identity | Test a new device, wrong or expired code and successful sign-in. Check an unauthorised browser origin in the automated auth suite. | No private screen before verification. The unapproved cookie request is denied. |
| S04 | Web and mobile | Refresh two tabs, log out during refresh, revoke the phone and restart it. | No duplicate refresh race, resurrected login or leaked cached screen. Server revocation takes effect. |
| S05 | Backend | Use two synthetic customer fixtures and a staff role fixture in automated integration tests. Check order, receipt, document, account, support and role boundaries. | Only the owner or explicitly authorised staff member can read or change the permitted data. Denials change no state. |
| S06 | Both clients | Place one reviewed BUY on the phone, then refresh Orders in the browser. | Same account, run and order ID. At the same version, state, holds, fills and remaining shares agree. |
| S07 | Backend and QA | Trigger two rapid confirmations in a UI test. Exercise identical and changed payloads with the same key in the integration suite. | One order and one hold for the same intent. A conflicting payload is rejected. |
| S08 | Integration | Let TEST commit an order and suppress the reply in a controlled test harness. Test a missing receipt followed by completion. | Clients show uncertainty, recover the original result and create no second order. Record D04 separately. |
| S09 | Database | Exercise uncertain Oracle commit handling in an isolated, approved database test. | Both committed and uncommitted outcomes reconcile correctly. Preserve evidence or keep D04 open. |
| S10 | Trading | Simulate a 400-share fill from 1,000 shares, cancel the remaining 600 and process settlement. | Prior fill and fees survive. Holds release correctly. Settlement occurs once. Data checks pass. |
| S11 | Worker | Stop and restart a disposable TEST worker during a controlled job. | Monitoring identifies stalled progress. Processing resumes with no duplicate business effect. |
| S12 | Files | Check permitted, blocked and scanner-unavailable fixtures. Test access from another synthetic user. | Only clean, usable, authorised content is available. Failed scans never grant access. |
| S13 | Privacy | Inspect logs, crash events, screenshots, backgrounding, logout and account switching. | No password, token, code, private screen, full receipt key or prior user's data is exposed. |
| S14 | Reliability | Exercise rate limits, a stale quote, an API outage and unavailable Firebase. | No new trade on stale data, retry storm, fabricated success or fallback to mock data. |
| S15 | Release | Test the previous supported phone build against the candidate API and rehearse a compatible rollback. | Both builds can read safely. Existing requests remain recoverable. |
| S16 | Operations | Restore database and private files in an isolated network. | Reconciliation, owner checks and document links pass. Record recovery time and data-loss window. |

### AWS release checks

Run S01–S16 above and record AWS01–AWS10 against the exact resources in the release record. Use a disposable TEST dataset and controlled failure tests. Keep payment, broker and live-market services disconnected.

| ID | Check | Expected result |
| --- | --- | --- |
| AWS01 | Verify account, caller role, region, resource tags, secrets and database identity. | The signed release manifest and all service targets agree. TEST roles cannot target PAPER_PROD. |
| AWS02 | Review both website and origin DNS records, certificate coverage and renewals. Check the WAF policy from approved and unapproved test networks. | Only authorised testers reach the demo, including through the default distribution name. The origin is restricted to the intended CloudFront path. |
| AWS03 | Review S3 public access settings and the OAC policy. Compare a direct unsigned request for a known web object with its authorised CloudFront request. | Direct read is denied. CloudFront serves the correct build. No customer object is present. |
| AWS04 | Refresh `/app/orders/1001`. Request a missing asset and an unknown API route with the TEST harness. | The route loads the React shell. A missing asset fails. The API returns a failure status without serving the SPA. |
| AWS05 | Use two synthetic identities with the same private API URL, repeat a login refresh and check a receipt using its operation query. | No shared cache hit, cross-user data or cookie. Authorisation, cookies, operation and idempotency survive the proxy path. |
| AWS06 | Review target health, API scheme, effective source address and native/Wi-Fi access. Verify the effective rate limit with an approved test. | The correct client is recognised. Only the ALB reaches 8443. Port 3000 is local to the host. |
| AWS07 | Reboot the test instance during a planned window. Verify the EBS volume, runtime settings, images, NGINX, worker and background jobs. | The host waits for the correct volume and secret files. No new empty file store, duplicate job or stranded hold appears. |
| AWS08 | Issue a new-device challenge through the selected mail path. Test a delivery failure and a scanner outage. | A permitted tester can sign in. An unavailable dependency does not bypass identity or file checks. |
| AWS09 | Restore the RDS database and related files to isolated targets. Restore the previous web version and API digest in a rehearsal. | Recovery targets are met. Receipt, ledger, file and permission checks pass before traffic resumes. |
| AWS10 | Review alert receipt, storage retention and permissions on diagnostic evidence. | The operator receives a test alarm. No credential, full receipt path or private payload appears in shared evidence. |

**First five minutes of the demo** — Log in on web, complete the mobile verification, open the same synthetic account and run, submit one reviewed order on mobile, then refresh Orders on web. Compare the order ID, state and version. Show the worker advancing the order. Keep a separate controlled recording for network failure and recovery.

### Fixture checks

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

### Example of a release-blocking result

The phone displays **Order berhasil** immediately after a timeout. The web client finds a single accepted order, and the database is consistent. **Fail S08.** The phone claimed a result without evidence. Change the phone to show **Hasil belum diketahui**, preserve the reference, offer **Periksa status** and verify the original receipt before changing the message. Repeat the test with an original rejection too.

## 5. Record results and decide whether to release

Use one row per required check and build. Attach a separate observation for every supported platform or subcase. The parent check passes only when every required subcase on that build passes. Never merge results from different images or silently remove a blocked device.

| Status | When to use it | What happens next |
| --- | --- | --- |
| `PASS` | Expected and observed outcomes agree on the identified candidate. Redacted evidence is available. | Reviewer confirms scope and evidence. |
| `FAIL` | An observed result differs from a requirement. | Link the defect, impact and owner. Repeat the failure and related paths after repair. |
| `BLOCKED` | A required service, build, target or approved test facility is unavailable. | Name the missing dependency and person who can resolve it. |
| `NOT RUN` | The team has not attempted the check. | Keep the check outstanding. |

### Scope and stop conditions

- **CP3 web demonstration** — Agree on the demonstration scope before running. Deliver the React source and README, prototype comparison, reachable TEST URL, real login and business-flow evidence. If the phone is excluded, demonstrate the order on web and mark the mixed-device checks as outstanding. Never claim cross-device verification from two browser tabs.
- **Internal mobile demonstration** — Include at least one installed signed preview, real device verification, the two-client order comparison, logout and privacy, and controlled status recovery. Record any untested OS. Do not describe an Expo web preview as a signed application.
- **Full AWS and Firebase rehearsal** — Run the complete 34-check set when the entire described scope applies. The example checker below intentionally requires every row. A reduced demonstration must use a separate approved scope record and disclose omissions.
- **Wider paper release** — Require applicable functional, access, integrity, D04, device, recovery, privacy and operational evidence with independent approval. A retired Firebase lab can be documented as outside the release scope with explicit proof of removal. A missing required test remains open. The release owner records the exact supported scope before sign-off.

**Hold the affected release immediately** for cross-user access, exposed secrets, a duplicate or unexplained hold, ledger inconsistency, unverified success after a timeout, a deployment to the wrong environment, or a broken authorisation boundary. A numerical pass percentage cannot override these findings.

### Example release record

The row below describes a hypothetical failure. It is not an observation from the project.

| Field | Example |
| --- | --- |
| Run and check | TEST-R17, S08, Android preview and web |
| Expected | The phone shows an uncertain result. It checks the existing receipt. |
| Observed | The phone reports success before the receipt exists. |
| Business data | One server-side order in the controlled fixture. |
| Decision | FAIL. Hold the affected flow. Assign the mobile owner. |
| Evidence | Restricted test recording, synthetic order alias and redacted request references |
| Retest | Repeat S07, S08, S13 and AWS05 on the repaired build. Preserve the original result. |

### Optional local evidence checker

This dependency-free example checks an evidence register for the full 34-check rehearsal. Use opaque evidence references that a reviewer can resolve. Keep the actual evidence restricted. Passing the checker does not prove that an external test ran or that its result was truthful.

**`acceptance.mjs`**

```js
function ids(prefix, count) {
  return Array.from({ length: count }, (_, i) => prefix + String(i + 1).padStart(2, '0'))
}
export const required = Object.freeze([
  ...ids('S', 16), ...ids('AWS', 10), ...ids('F', 8)
])

export function review(build, rows) {
  if (typeof build !== 'string' || !build.trim() || !Array.isArray(rows)) {
    throw new Error('Invalid run')
  }
  const seen = new Set()
  const issues = []
  const text = value => typeof value === 'string' && value.trim().length > 0
  for (const row of rows) {
    if (!row || !required.includes(row.id)) {
      issues.push('Unknown check')
      continue
    }
    const id = row.id
    if (seen.has(id)) issues.push(id + ' duplicate')
    seen.add(id)
    if (row.build !== build) issues.push(id + ' wrong build')
    if (row.status !== 'PASS') issues.push(id + ' incomplete')
    if (![row.owner, row.reviewer, row.evidence, row.observed].every(text)) {
      issues.push(id + ' missing evidence or attribution')
    } else if (row.owner.trim().toLowerCase() === row.reviewer.trim().toLowerCase()) {
      issues.push(id + ' needs independent review')
    }
  }
  for (const id of required) if (!seen.has(id)) issues.push(id + ' missing')
  return { decision: issues.length ? 'HOLD' : 'READY_FOR_REVIEW', issues }
}
```

**`acceptance.test.mjs`** uses generated placeholders to test the checker itself. Never copy generated pass rows into a release ticket.

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { required, review } from './acceptance.mjs'

const build = 'unit-test-only'
const mock = () => required.map(id => ({
  id, build, owner: 'tester', reviewer: 'reviewer', status: 'PASS',
  evidence: 'placeholder-' + id, observed: 'synthetic unit test'
}))
test('all 34 records still require human review', () => {
  assert.equal(required.length, 34)
  assert.equal(review(build, mock()).decision, 'READY_FOR_REVIEW')
})
for (const [label, change] of [
  ['missing check', rows => rows.pop()],
  ['duplicate', rows => rows.push(rows[0])],
  ['wrong revision', rows => { rows[1].build = 'old' }],
  ['blocked', rows => { rows[2].status = 'BLOCKED' }],
  ['failure', rows => { rows[3].status = 'FAIL' }],
  ['missing evidence', rows => { rows[4].evidence = '' }],
  ['same reviewer', rows => { rows[5].reviewer = 'Tester' }],
  ['unrecognised check', rows => rows.push({ id: 'X99' })]
]) {
  test(label, () => {
    const rows = mock()
    change(rows)
    assert.equal(review(build, rows).decision, 'HOLD')
  })
}
```

Run `node --test acceptance.test.mjs`. For a real register, construct `rows` from a reviewed, private export with fields `id`, `build`, `status`, `owner`, `reviewer`, `observed` and `evidence`. Use one build label bound to the immutable release manifest. Compare evidence manually with the observed behaviour and confirm the reviewer identities.

## 6. Handoff and triage

| Symptom | Inspect first | Evidence that clears it |
| --- | --- | --- |
| API test is green but mobile has no verification code | Mail switch, worker delivery, selected SES region, test recipient and challenge expiry | A synthetic challenge arrives and a deliberate delivery failure remains unauthenticated. |
| Tests pass locally but a protected route fails on AWS | CloudFront forwarding, browser origin, cookies, proxy trust and WAF decisions | The final hostname works for each client, with the denied path still denied. |
| Order remains pending | Expected market phase, worker heartbeat, current run and any service pause | Authoritative state advances or displays the correct pending reason. No duplicate trade. |
| UI diverges from the reported balance | Version, as-of time, holds, settled cash and test fee schedule | Reconciled server records and consistent values for the same version on both clients. |
| A check passes after several retries | Timing assumptions, shared fixtures, job leases and cleanup order | A reliable repeat with recorded cause or an unresolved defect. Preserve all earlier failures. |

Keep a minimal evidence pack with the run manifest, per-check results, environment and build details, anonymised screenshots, relevant data-check output, unresolved risks, rollback reference, reviewers and decision. Remove bearer headers, cookies, keys, codes, mailbox contents, build links with embedded access, private host details and full URLs containing identifiers. Set a retention date for the pack.

### Release ticket

Copy this section into each release ticket. Use evidence links with appropriate permissions. Do not attach credentials or unredacted browser network captures.

| Field | Record |
| --- | --- |
| Release, target, date and owner | |
| Approved backend, web, shared and mobile commits | |
| API specification checksum and compatible app versions | |
| Image digest, web checksum and signed mobile build IDs | |
| Oracle environment, schema change and restore evidence | |
| AWS account alias, region, release role and cost owner | |
| Route 53 names, ACM renewals, WAF, ALB, target health and proxy tests | |
| S3 web bucket, distribution ID, function revision and HTML version ID | |
| EC2 identity, EBS mount and restore point, ECR digest and rollback version | |
| Mail route, sending region, code-delivery evidence and scanner status | |
| Gateway hostname, TLS and cookie checks | |
| Secret rotation evidence and reviewer | |
| Worker heartbeat and completed job reference | |
| S01–S16, AWS01–AWS10 and F01–F08 results, skipped scope and evidence | |
| Open risks, named owners and deadlines | |
| Rollback artifacts, operator and escalation contact | |
| Decision and independent reviewer | Hold until reviewed |

**Individual check record** — Test ID · build · device or browser · synthetic preconditions · expected result · actual result · pass/fail/blocked/not run · redacted evidence · owner · next action.

## 7. References

Use the actual release contract and implementation scripts. The BIONS AWS guide v1.1 sections 10–13 supplied S01–S16, AWS01–AWS10 and the recovery model. The additional F checks are defined in the companion fixture guide. The descriptions above propose a team workflow.

- [Node.js test runner](https://nodejs.org/api/test.html), [Playwright assertions](https://playwright.dev/docs/test-assertions), [React Native testing overview](https://reactnative.dev/docs/testing-overview) and [Expo unit testing](https://docs.expo.dev/develop/unit-testing/).
- [OWASP ASVS](https://asvs.owasp.org/), [OWASP MASVS](https://mas.owasp.org/MASVS/), [API Security Top 10](https://owasp.org/API-Security/editions/2023/en/0x11-t10/), [NIST secure software development](https://csrc.nist.gov/pubs/sp/800/218/final) and [NIST incident response](https://csrc.nist.gov/pubs/sp/800/61/r3/final).
- [Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite/connect_firestore), [Firebase rules testing](https://firebase.google.com/docs/rules/unit-tests), [CloudFront cache policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-cache-policies.html) and [RDS point-in-time recovery](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIT.html).
