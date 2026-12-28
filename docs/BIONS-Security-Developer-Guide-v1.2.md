# Security Developer Guide

**BIONS · Guide 1 of 4 · Version 1.2 · 27 December 2026**

**Start with one private order.** Can customer A see it in the browser and on the phone while customer B cannot read its receipt, cancel it or open its statement? Start with the role table in section 2, implement the session and API flows in sections 5–7, then use section 9 before merging.

**Who uses this** — Web, mobile and backend developers, reviewers and the person responsible for security. The output is a reviewed operation with permission checks, private storage, an observable failure path and redacted test evidence.

**Scope** — Paper trading with synthetic users and virtual funds. Keep **Simulasi — menggunakan uang virtual** visible on every screen. The application stack is React and React Native in JavaScript, one Node.js and Express API, a separate worker and Oracle. No live broker, bank connection or real transfer is included.

**Before use** — This guide expands the BIONS AWS guide v1.1. It describes a proposed implementation and expected checks. Verify the selected repository commit and `backend/docs/openapi.yaml` before release. No live service, signed build or cloud account has been certified here.

**Companion guides** · [Deployment & Infrastructure Guide](BIONS-Deployment-and-Infrastructure-Guide-v1.2.md) · [Mock Data & Firebase Integration Guide](BIONS-Mock-Data-and-Firebase-Integration-Guide-v1.2.md) · [Integration & Security Testing Guide](BIONS-Integration-and-Security-Testing-Guide-v1.2.md)

## Contents

- [1. Release baseline](#1-release-baseline)
- [2. Who may do what](#2-who-may-do-what)
- [3. Security standards](#3-security-standards)
- [4. Security controls](#4-security-controls)
- [5. Sign-in and sessions](#5-sign-in-and-sessions)
- [6. REST integration](#6-rest-integration)
- [7. Implementation patterns](#7-implementation-patterns)
- [8. Protect the AWS boundary](#8-protect-the-aws-boundary)
- [9. Respond to a security event](#9-respond-to-a-security-event)
- [10. References](#10-references)

## 1. Release baseline

### Decide which code you are deploying

The backend summary and review dated 11 December describe `docs/fix-doc-errors` at `62fc226`. At that time, `main` was `f4406e0` and PRs 23–25 were still separate. The newer report describes 128 API operations and 16 worker jobs. These counts help identify the snapshot. They say nothing about the revision currently deployed.

1. Record the approved backend commit, web commit, mobile commit and shared package version. Check which fixes actually reached that release. A branch name can move.
2. Read `backend/README.md`, `RUN-AND-TEST.md`, `backend/docs/openapi.yaml`, the lockfiles and the environment example from that revision. Record a checksum of the API specification. Read the Dockerfile entry point before using the deployment example.
3. Compare the contract with both clients. If an endpoint, permission or response differs, resolve it with the backend owner and add a test. Keep the affected action disabled until the difference is resolved.
4. **Verify earlier credential exposure was contained.** Project notes flagged a previously committed DEV `.env`. Find the rotation record. If there is no proof, replace exposed credentials at their source, retire compromised signing keys, revoke affected sessions, check access logs and review any reuse across environments. Removing the file from the branch does not revoke a credential. Never paste old values into a ticket.

| Area | Documented starting point | Check before use |
| --- | --- | --- |
| Runtime | Node.js 24, Express 5, ES modules, Zod 4, Oracle Thin driver | Match the tested patch and lockfiles. Check the actual entry points. |
| Database | The Python generator uses `database_template/tools/schema_v11.json`. Both processes compare tables and columns with `backend/src/db/schemaManifest.json`. | Check constraints, triggers, indexes and reference rows separately. Use one schema workflow. The older Flyway proposal is superseded for this branch. |
| Integration tests | Oracle and ClamAV suites, Bruno contract tests and data checks are described in the review. | Rerun on the release commit. The documented image secret scan still needs a separate check for vulnerable packages. |
| Open issues | D04 covers an uncertain Oracle commit. D15 covers hosting, TLS, registry and recovery. D16 covers privacy, retention and support access. | Assign an owner and collect evidence. A simulated lost HTTP reply cannot close D04. |
| Optional features | D05 covers external login and recovery. D13 covers the assistant. Push delivery was a logging stub. D19 leaves `returnPercent` empty. | Keep unverified features off. Display `Belum tersedia` for a missing return. Do not request push permission for a logging stub. |

### Choose the right environment

| Target | Data and access | Release rule |
| --- | --- | --- |
| Local DEV | Disposable Oracle schema, Mailpit, synthetic accounts, developer device | Keep development servers private. Use the local test fixtures only here or in a separate lab. |
| Firebase lab | Isolated Firebase project or Emulator Suite | Fictional data only. Distinct build identity and access rules. No BIONS credentials. |
| Hosted TEST | `NODE_ENV=production` with `BIONS_ENV=TEST`, dedicated Oracle credentials and synthetic users | Run the actual API and worker. Restrict access to testers. This is the recommended demo target. |
| PAPER_PROD | `NODE_ENV=production` with `BIONS_ENV=PAPER_PROD` | Separate database, identities, keys, files, mail, monitoring and backups. Real identities require additional privacy and security review. Funds stay virtual. |

Never point a test runner, seed script or classroom reset at PAPER_PROD. Use different network permissions and database grants so a mistaken environment variable cannot grant that access.

## 2. Who may do what

Start a feature by writing down the actor, the resource, the allowed action and the authoritative record. A valid login identifies the person. A separate check decides whether that person may carry out this action on this particular record.

### The paths that cross a trust boundary

```mermaid
flowchart TD
    W["Web session"] --> G["CloudFront and WAF"]
    M["Mobile session"] --> G
    G -->|Private API responses| P["ALB and NGINX"]
    G -->|Static files| S["Private web bucket"]
    P --> A["Express checks access"]
    A --> O[("Oracle transactions")]
    A --> D["Private documents"]
    B["Worker"] --> O
    B --> D
```

The browser and phone can be modified by their users. Trust only server decisions. A trusted proxy can supply connection metadata after its path has been verified. It cannot grant account access. A worker also needs a narrowly scoped identity and must recheck the job and resource state before making a change.

| Area | Access decision at the server | Evidence |
| --- | --- | --- |
| Customer account, orders, receipts, cash and statements | Bind every record to the authenticated customer. Check the account, paper run and parent-child relationships together. A historical run may remain readable but cannot accept a new order. | S05, S06, S10 |
| Moderator | Only authorised moderation tasks on the applicable report and content revision. No access to private trading records through moderation. | S05, S13 |
| Support | Limit case access to the permitted scope. Reveal the minimum required metadata. Audit exceptional access. | S05, S13 |
| Research publisher | Validate active permission, publication state and the exact approved file version. | S05, S12 |
| Trading operations | Check the particular service control, environment, reason and permission. A service switch cannot edit a posted journal. | S05, S11 |
| Security operations and administration | Check active grants on every action. Apply the stricter rule for actions on staff. Log role changes and revocations. Require the separate privileged sign-in decision in section 5. | S03–S05 |
| Automation | Use the deployment identity for release tasks and a limited runtime identity for API or job work. Keep schema changes in a separate migration role. | S01, AWS01, AWS07 |

Check these proposed permissions against the selected revision. The names used in the backend reports include `CUSTOMER`, `MODERATOR`, `SUPPORT`, `RESEARCH_PUBLISHER`, `TRADING_OPS`, `SECURITY_OPS`, `AI_OPS` and `ADMIN`. Confirm actual grants and expiry in the server definitions. Leave an unrecognised role without access. Never add a blanket administration exception to customer routes.

### Review the highest impact failures first

| What might go wrong | Prevention | How the team would notice | First response |
| --- | --- | --- | --- |
| A second user sees the first user's portfolio | Scope the query, clear the old cache and disable shared API caching. | Two-user test, private cache headers and customer-switch check | Stop the affected view and preserve a redacted timeline. |
| An expired grant still allows changes | Recheck active grants in the service and at the transaction boundary. | Denied-action and revocation tests | Revoke affected sessions and review changes made in the interval. |
| A slow reply creates two holds | Bind one key to the reviewed action and enforce durable uniqueness in Oracle. | Receipt, order and reservation counts | Pause new submissions if integrity is uncertain. Reconcile the original intent. |
| A staff member opens an unchecked attachment | Quarantine each version until the documented scanner result permits use. | Scan backlog, failure alarm and download test | Keep that file inaccessible. Isolate affected uploads. |
| A build contains a secret | Use a strict list of public variables, scan the built output and isolate build permissions. | Release review and secret alert | Revoke or rotate the credential and withdraw the affected artifact. |
| A stale recovery link authorises a new action | Open only a validated internal screen and require the current server session and explicit confirmation. | Native link and session-restoration tests | Block the route until revalidation works. |

For every new feature, add one allowed example, one denied example and one failure during processing. Record the response, any permitted audit events and which business records must remain unchanged.

### How the four guides use the checks

S01–S16 identify application checks, AWS01–AWS10 cover the deployment and F01–F08 cover fixture handling. The testing guide defines the full cases and evidence rules. For example, S05 means two synthetic users and a limited staff role can access only their permitted records. S08 checks a lost reply. S09 checks an uncertain Oracle commit. Keep the two results separate.

## 3. Security standards

Use the following as a review checklist. The proposed target is **OWASP ASVS 5.0.0 Level 2** for applicable web and API requirements, plus a mobile review against **OWASP MASVS**. Record every applicable requirement and the reason for each exclusion. The examples below cover selected controls. They do not establish certification, regulatory approval or complete protection against attacks.

| Reference | BIONS implementation | Evidence to keep |
| --- | --- | --- |
| [OWASP ASVS 5.0.0](https://asvs.owasp.org/) | Review identity, access, session, input, configuration and data handling. Start with [v5.0.0-8.2.1 and 8.2.2](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x17-V8-Authorization.md) for permitted functions and individual records. | Versioned requirement, responsible person, test, result and release commit |
| [OWASP API Security Top 10, 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/) | Check access to individual orders, accepted fields, staff functions, costly operations, external calls and forgotten endpoints. | Route inventory, role tests, quota tests and accepted request schemas |
| [OWASP MASVS](https://mas.owasp.org/MASVS/) | Check device storage, platform security services, authentication, network traffic, links, dependencies, tamper resistance and privacy. | Signed-build tests on supported phones, including backgrounding and reinstall |
| [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) | Use as an authentication benchmark. Review password handling, recovery and stronger staff authentication. | Documented gap between the current email challenge and the target in section 5 |
| [NIST SP 800-218](https://csrc.nist.gov/pubs/sp/800/218/final) | Protect source, dependencies, build identities and release artifacts. | Reviewed changes, locked dependencies, scan results and immutable release IDs |
| [NIST SP 800-61 Rev. 3](https://csrc.nist.gov/pubs/sp/800/61/r3/final) | Prepare for incidents, detect problems, contain the impact and verify recovery. | Exercise record, incident timeline, restoration result and follow-up owner |

**Team rule** — Mark a check `PASS`, `FAIL`, `BLOCKED` or `NOT RUN`. A missing dependency or skipped required test cannot be recorded as a pass. Keep the evidence outside public repositories if it contains sensitive details.

**AWS design review** — Use the [AWS Well-Architected Framework](https://aws.amazon.com/architecture/well-architected/) to record the main security, reliability, operational and cost trade-offs. In particular, record the single EC2 failure point and how to recover files and Oracle together.

## 4. Security controls

### Protect data and secrets

| Data | Where it may live | Keep it out of |
| --- | --- | --- |
| DB, SMTP, signing, deployment and service-account credentials | Approved secret manager and the specific service at runtime | Git, Docker layers, build arguments, client bundles, Expo updates and reports |
| Passwords, codes, refresh credentials and access tokens | Only the authentication path and approved storage in section 5 | URLs, screenshots, analytics, browser storage, debug tools and crash reports |
| Balances, order history, account identifiers and PDFs | Authorised API responses, private Oracle records and approved encrypted storage | Public buckets, Firebase, unauthorised caches, notifications and shared device storage |
| Diagnostics | Restricted logs with request ID, route template, safe code, duration and build | Request bodies, raw headers, query strings, receipt keys, full paths, email contents and SQL values |
| Public configuration | Reviewed API base, deployment label and interface flags | Any value that grants privileged access |

- Inventory credentials by owner, environment, purpose, expiry and rotation date. Use different values for DEV, TEST and PAPER_PROD. Keep only placeholder values in `.env.example`.
- For routine signing-key rotation, deploy verification support first, switch issuance, wait through the approved token lifetime and remove the previous key. The reviewed branch describes `JWT_PREVIOUS_SECRET_HEX`. Verify the rollout across replicas. **For a compromised key, stop trusting it immediately** and close affected sessions. Never roll back to it.
- Encrypt volumes, file storage and backups. Define retention and deletion by data category, including logs, backups, support attachments and simulator history. Name the person who approves access and disposal. Test restoration before inviting real users.
- Log privileged changes separately with actor, target reference, timestamp, reason, outcome and incident reference. Restrict read access and protect audit history from edits. Redact recordings before sharing them.

### Protect the API and database

| Control | Implementation | Acceptance check |
| --- | --- | --- |
| Transport and proxy | Use HTTPS, TLS 1.3 where available and current TLS 1.2 where needed. Validate certificates. Trust only the actual proxy path. Apply request size and time limits. | External traffic reaches only the gateway. The API identifies the correct client address and scheme. |
| Input and output | Use strict Zod schemas for path, query, headers and body. Check character counts, encoded byte limits, allowed enums, integer ranges and decimal scale. Return only permitted fields. | A customer cannot set a role, balance, account owner, scan state or order status. Errors reveal no internals. |
| Access control | Verify the active user and session, role validity, account ownership, run, restrictions and parent-child relationship. Scope data queries to the authorised principal. | With two controlled TEST accounts, each sees only its own private orders, receipts, files and support records. |
| SQL and transactions | Bind values in node-oracledb. Allowlist any selectable sort columns. Use one connection per transaction, consistent lock order and a bounded pool. Release connections in cleanup. | Integration tests show no duplicate holds, overspending, negative available shares or unbalanced journals under concurrent requests. |
| Abuse prevention | Set limits for login, verification, refresh, orders, search, uploads and expensive exports. Combine account and IP controls. Share counters across replicas when needed. | A controlled TEST quota is enforced consistently. A blocked request changes no business data. |
| Staff tools | Require the current permitted role, purpose, reason and audit record. Use a protected staff access path. Expire grants and remove access on revocation. | A customer cannot operate switches. A revoked role stops working on the next protected action. |
| Errors | Use a safe machine code and request reference. Return controlled JSON for API errors. Keep stack traces, driver errors and raw messages private. | Browser and phone can show the same safe explanation without exposing credentials or database details. |

**Oracle deployment rule** — Make the listener reachable only over approved private networking. Use the provider's verified TLS or mutual TLS connection. Use a protected, read-only wallet mount when required. Check that the installed Thin driver and the application's connection adapter support the selected method. Keep DDL privileges with the migration identity.

Budget connections across the whole release, including overlap during upgrades. For example, two API instances with a maximum of eight each plus one worker with four and six spare connections require capacity for 26 sessions. Overlapping a further API replica adds eight. Measure against the actual Oracle limits.

### Protect each client

**React web**

- Keep the browser on the same origin as the API. Configure Helmet on Express and apply equivalent browser headers to the static HTML at the gateway. Express cannot add headers to a page served directly by a static host.
- Render community and research content as text. If rich text is necessary, sanitise it with a maintained allowlist and restrict link protocols. Review third-party scripts and keep private screens out of session recordings.
- Test a Content Security Policy in report-only mode, then enforce it. Begin with scripts and API calls limited to the site, block object embeds, restrict base URLs and prevent unapproved framing. Test charts and any map provider before approving extra sources.
- Set `Cache-Control: no-store` on private API and download responses. Exclude them from service-worker caches. Clear user-scoped query data on logout, account change and run reset. Check the browser Back button after sign-out.

**React Native**

- Keep public preferences in ordinary storage. Use OS-protected storage for approved credentials. Do not put tokens in persisted Redux, Zustand, TanStack caches or AsyncStorage. Handle locked devices, storage errors and reinstall.
- Mask financial values on backgrounding, including chart labels, accessibility text and previews. Recheck the session on resume. Test screenshot and app-switcher behaviour on each supported OS and document limitations.
- Allow only approved deep links and validate IDs. A link may open an authorised review. It must never sign in a user, confirm an order or select a new API server.
- Request permissions at the point of use. A denied location permission should leave trading available. Remove developer servers, debug logging, broad cleartext exceptions and mock switches from release builds.

### Files, community and optional AI

1. Send the raw bytes with the correct MIME type to the documented upload route. The reviewed contract uses `POST /uploads` or `POST /staff/research/uploads`. It rejects multipart `FormData`. Check content signatures, type, size, ownership and quota on the server.
2. A `202` only acknowledges receipt. Keep the file private and quarantined. Check `GET /uploads/{fileId}` until a documented result is available. Permit use only when the scan is clean and the server returns `usable: true`. Check authorisation again on download.
3. Keep ClamAV private and current. The reviewed Compose setup can point at a missing scanner. If the scanner is unavailable, turn uploads off or keep files inaccessible. Generated statements also need owner checks and private storage.
4. Prevent community, support and research content from invoking privileged actions. If Passijo is added later, use an approved server-side adapter, permission-filtered educational content and a separate budget. Keep credentials and private trading history out of prompts. Give the assistant no authority to submit or cancel orders.

## 5. Sign-in and sessions

Use separate sessions for the same customer. All route names in this section are relative to `/api/v1`.

| Step | Browser | Phone |
| --- | --- | --- |
| `POST /auth/login` | Send `username`, `password` and `clientType: "WEB"`. Omit `deviceKey`. | Send `clientType: "MOBILE"`, credentials and the installation's 43-character `deviceKey`. |
| `202 CODE_REQUIRED` | Show the challenge screen. Keep its ID in memory. | Same flow. Keep a six-digit code as text so a leading zero survives. |
| `POST /auth/login/verify` | Submit `challengeId` and `code`. Respect expiry and remaining attempts. | Same fields. Never log the code or display it in push messages. |
| Completed login | Keep the access token in memory. Use `credentials: "include"` on browser auth calls. | Keep the access token in memory. Store the JSON refresh credential in `expo-secure-store`. |
| Restore and refresh | `POST /auth/refresh` with `{}` and the cookie. Coordinate refresh across tabs. | Confirm the native body, installation key encoding and rotation rules from the chosen API revision. Securely replace the old credential before continuing. |
| Logout and device revocation | Call `POST /auth/logout`, expire the session through the server and clear private view state. | Use the documented native body. Remove the refresh credential. Treat installation identity and session credentials separately. |

**Server checks**

- Keep login and verification responses private and uncached. The documented password policy requires at least 15 characters and at most 72 bytes for bcrypt. Reject overlong values before hashing. Use asynchronous password verification, generic credential failures and bounded attempts. Review the policy separately against the chosen authentication standard.
- New customer devices and every staff login require the documented email challenge. A `202` from login is still unauthenticated. The reviewed challenge ends after five failed codes and requires a fresh login for a new code. Load `GET /me` and verify current roles before showing private screens.
- **Staff access gap.** NIST SP 800-63B-4 excludes email from out-of-band authentication. Keep the existing challenge for the controlled demo. Before opening privileged access to real users, require a reviewed phishing-resistant method such as WebAuthn passkeys or security keys, with tested enrolment, recovery and revocation. This is a proposed release requirement.
- Verify the access token signature using approved algorithms and keys, configured issuer, audience and expiry. Validate session and user identifiers against current server state. The project guides describe 15-minute access tokens and a seven-day session by default. Use the returned expiry fields for display and enforce expiry on the server. Store refresh tokens as hashes on the server, rotate on use and revoke the affected session family on confirmed reuse.
- The browser contract uses `bions_refresh` and `bions_device`, both HttpOnly, SameSite Strict and scoped to `/api/v1/auth`. Require Secure on hosted HTTPS. Allow exact origins in `CORS_ORIGINS`. Check Origin for cookie-authenticated refresh and logout. Apply CSRF protection to cookie-authenticated state changes. Browser CORS does not grant permissions to a phone or an API caller.

**Race conditions to test** — Serialize refresh within each client and coordinate web tabs without sharing tokens. A late refresh must never restore a logged-out account. Retry a safe read at most once after successful refresh. Never replay a financial write as part of automatic refresh. On refresh reuse, expiry or revocation, erase private data and require sign-in. On a temporary outage, keep private views locked and offer a retry. If offline logout cannot confirm server revocation, block automatic restoration and explain the remaining risk.

**Native release check** — A 43-character length alone does not specify how to generate an installation key. Verify the permitted encoding, native refresh and logout bodies, key removal and device revocation with redacted examples. Until confirmed, keep automatic sign-in disabled. Never fabricate a browser Origin or rotate a revoked device identity to bypass the decision.

## 6. REST integration

### Share a contract across both clients

Use one versioned API base ending in `/api/v1`. The following paths are relative to it. Confirm required parameters, bodies, status codes and permitted roles against the release OpenAPI document.

| User task | Route examples | What to check or refresh |
| --- | --- | --- |
| Select account | `GET /me`, `GET /accounts`, `GET /accounts/{id}/cash` | Current customer, active paper run, buying power, onboarding and consent |
| Review a trade | `GET /instruments/{id}/quote`, `GET /market/sessions/today` | Quote age, current trading session and server rules |
| Place or read an order | `POST /orders`, `GET /orders`, `GET /orders/{id}` | Accepted order, holds, version, fills and settlement state |
| Cancel remainder | `POST /orders/{id}/cancel` | Send the last `expectedVersion` when supported. Recheck remaining shares and existing fills. |
| Check a lost reply | `GET /requests/{idempotencyKey}?operation=PLACE_ORDER` | Original outcome, then current resource |
| Fund or reset | `POST /accounts/{id}/transfers`, `POST /accounts/{id}/runs` | Operation-specific receipt, current run, cash and dependent views |
| Portfolio and documents | `GET /accounts/{id}/positions`, `GET /accounts/{id}/performance`, `GET /documents/{id}/file` | Correct owner, as-of time, available values and authorised bytes |

Keep a contract row for each feature with its operation ID, auth, required headers, request shape, success, failure and one redacted test example. Both clients should use the same fixtures. Add fields compatibly because an installed phone can outlive a web release.

**Shared transport rules**

- Build requests from known relative paths. Reject arbitrary server URLs, unexpected redirects and duplicate prefixes. Send bearer credentials only to the intended API. Check status, response type and required fields. A successful HTML response from a web fallback is an integration error.
- Send IDR amounts as canonical strings such as `"5000.00"`. Use integer sen for exact arithmetic. Keep IDs as positive safe integers where specified. Send UTC instants, show market times in `Asia/Jakarta` and preserve date-only fields as dates.
- Scope each cached read by environment, customer, account and run. Ignore late results from a previous login or closed run. A closed run requires a new review. Never move a draft into a new run automatically.
- Read `error.code`, `error.requestId` and permitted `error.details`. Explain a `400` near the field, handle `401` according to the login state, respect `403`, and refresh current facts on `409`. For `429` or temporary `503`, respect `Retry-After` where present. Bound retries to safe reads. An uncertain write needs a receipt check.

### Worked example — one order, one result

Use only a provisioned TEST fixture. The IDs and amounts below come from the worked project example. For an actual test, select a valid current instrument, account, run and price.

```http
POST /api/v1/orders HTTP/1.1
Host: trade-test.example.com
Authorization: Bearer <access-token-in-memory>
Content-Type: application/json
Idempotency-Key: <fresh-uuid-for-this-confirmation>

{
  "accountId": 501,
  "paperRunId": 901,
  "instrumentId": 101,
  "side": "BUY",
  "orderType": "LIMIT",
  "quantity": 1000,
  "limitPrice": "5000.00",
  "timeInForce": "DAY"
}
```

An **idempotency key** identifies one confirmed action across attempts. Generate it once and keep it with the unchanged request. The API should bind the key to the authorised actor and operation, detect a changed payload, and atomically record the business change and its receipt. Verify this in Oracle. A disabled button alone cannot guarantee one result.

1. **Review.** Show the account, run, side, quantity, price, estimated fee and hold. For this fixture, 1,000 shares × Rp 5.000,00 plus Rp 7.500,00 gives Rp 5.007.500,00. Only the server can confirm the actual hold.
2. **Send once.** Acquire a synchronous lock before the first asynchronous step. A button and slide gesture must share the handler. Give immediate feedback, aiming for under 400 ms. Disable offline queuing and automatic mutation retries.
3. **Distinguish receipt from execution.** A `201` with `PENDING_ACK` is an accepted request. Display the reservation. A later fill and its settlement are separate events.
4. **Handle uncertainty.** A timeout, malformed success or `503 OUTCOME_UNCONFIRMED` may follow a commit. Show **Hasil belum diketahui** and **Periksa status**. Keep the original key. Avoid offering a second purchase.
5. **Check the original receipt.** Send the authenticated lookup with the same key and operation. Inspect `outcome`, `httpStatus`, `response`, `resourceType`, `resourceKey` and `completedAt`. A successful lookup can contain a rejected order. A `404 REQUEST_NOT_FOUND` leaves the result unresolved. Bound polling, then offer manual status, history and support.
6. **Refresh both clients.** After acceptance, fetch the current order, cash and positions. Compare the same order ID, run and version. If 400 of 1,000 shares filled, only 600 remain. Cancelling the remainder preserves earlier fills. A server order in `UNKNOWN` requires reconciliation and keeps cancellation unavailable.
7. **Recover safely.** Permit a replay only under the team's documented recovery policy, using the original key and identical frozen body. Resolve the first outcome before changing the order. On restart use approved owner-scoped recovery storage or authenticated history and support. Two independent confirmations on different devices may create two real simulator orders.

The required operation values are `PLACE_ORDER`, `CANCEL_ORDER`, `TOP_UP`, `WITHDRAW`, `RESET_RUN` and `OPEN_ACCOUNT`. Cancellation gets its own key. The reviewed API accepts an optional `expectedVersion`. On `VERSION_CONFLICT`, fetch the new state and require a fresh decision. A finished order may return `ORDER_NOT_CANCELABLE`. Never look up a cancellation using the placement key.

## 7. Implementation patterns

### Build one protected request path

Apply this sequence to each protected operation. Keep the public health check and other explicitly public routes in a separate, reviewed list.

1. **At the edge** — Terminate HTTPS, limit request size and duration, strip the origin marker before Express, and verify the proxy configuration. Disable CloudFront caching for both `/api` and `/api/*`. Forward the required auth, cookie, origin, idempotency and query fields.
2. **At the Express boundary** — Assign a server-controlled request reference. Set private response headers before any success or failure can be returned. Apply an early resource limit and the content parser for that specific route. An upload needs its own bounded byte stream.
3. **At authentication** — Validate the session and current account status. Resolve one server-side principal. Enforce browser origin and CSRF checks wherever cookies carry authority. Apply per-principal limits once the actor is known.
4. **At validation** — Check the route ID, request fields, byte size, supported types and allowed commands. Reject unknown write fields. A syntactically correct ID does not prove ownership.
5. **At the service** — Resolve the resource using both its identifier and the principal's scope. For a mutation, repeat state-dependent checks inside the transaction. Check the service switch, current consent, ownership, limits, version and active run before committing.
6. **At the repository** — Bind data values. Choose dynamic sort expressions from a fixed map. Reuse one connection throughout the transaction and release it in cleanup. Do not keep it open during email, AI or scanner calls.
7. **On the way out** — Construct an explicit response with permitted fields. Map exceptions to safe codes. Audit the action without copying the payload. Keep asynchronous work in a durable queue or transactional outbox.

### Example of a response boundary

The following plain JavaScript helper illustrates a limited order summary. The service supplies an **already authorised** projection from the current workspace. The example contract exposes four fields. Extend it only after checking the real response shape. Use a separate schema for full detail.

```js
// order-summary.mjs
const states = new Set([
  'QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED',
  'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'UNKNOWN'
])

export function orderSummary(row) {
  if (!row || ![row.orderId, row.paperRunId, row.version].every(
    n => Number.isSafeInteger(n) && n > 0
  )) throw new Error('ORDER_SUMMARY_INVALID')
  if (!states.has(row.status)) throw new Error('ORDER_STATE_UNRECOGNISED')
  return {
    orderId: row.orderId,
    paperRunId: row.paperRunId,
    status: row.status,
    version: row.version
  }
}
```

Use the helper only on the permitted record. If a new state is unsupported, surface a contract error and offer a status refresh. Never label an unsupported state as filled. A known `UNKNOWN` is an explicit reconciliation state with cancellation unavailable.

```js
// order-summary.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { orderSummary } from './order-summary.mjs'

const row = { orderId: 1001, paperRunId: 901, version: 1, status: 'PENDING_ACK' }
test('only the approved projection is returned', () => {
  assert.deepEqual(orderSummary({ ...row, internalNote: 'fictional' }), row)
})
test('unsupported states and invalid versions fail closed', () => {
  assert.throws(() => orderSummary({ ...row, status: 'FUTURE' }))
  assert.throws(() => orderSummary({ ...row, version: 0 }))
})
test('explicit reconciliation survives the mapper', () => {
  assert.equal(orderSummary({ ...row, status: 'UNKNOWN' }).status, 'UNKNOWN')
})
```

Save the two blocks together and run `node --test order-summary.test.mjs`. These tests check the mapper. S05 separately checks resource ownership at the API and database boundary.

### Handle races on both clients

| Event | Required behaviour |
| --- | --- |
| Three reads return an expired session together | Share one refresh attempt per session. Coordinate the browser tabs. Retry only safe reads once after success. |
| User signs out while refresh is running | Increment a local session generation, stop outstanding reads and ignore the earlier response. Revoke the session when reachable. Verify that a late cookie cannot restore a revoked session. |
| User B signs in while user A's portfolio request finishes | Discard the old result based on generation, user, account and run. Start masked. Clear old query and mutation data. |
| A phone is offline during confirmation | Explain the outage and preserve a safe draft if permitted. Never queue a trade for reconnection. Require a fresh review. |
| The device loses the refresh credential after rotation | Stop automatic recovery. Require fresh sign-in. Do not reuse the old credential to guess whether rotation succeeded. |
| A login code is submitted as a device is revoked | The server verifies the device again under the appropriate lock. Confirm no usable session remains on that device. |
| The customer backgrounds the app with a sheet open | Mask private values, avoid a sensitive task-switcher preview and require a new action to reveal. Foregrounding must never submit the form. |

### Audit a decision without recording its input

Use a typed, allowlisted event. A business audit record may have a restricted internal actor or resource reference. Operational diagnostics should contain fewer fields. The example below is fictional.

```json
{
  "event": "order.receipt.checked",
  "environment": "TEST",
  "route": "GET /api/v1/requests/:key",
  "operation": "PLACE_ORDER",
  "result": "UNRESOLVED",
  "requestRef": "qa-request-08",
  "durationMs": 82
}
```

Record the route template. Remove the expanded URI, original key, bearer header, customer name, amount, request body and code. Check error handlers, reverse-proxy logs, WAF samples and crash reports too. Use a restricted incident record to connect a safe request reference to the authorised investigation.

## 8. Protect the AWS boundary

| Layer | Minimum check before enabling TEST |
| --- | --- |
| CloudFront and S3 | Private bucket, all four public access blocks, OAC scoped to the distribution, versioned assets and no customer documents. No global SPA error rewrite. |
| WAF and ALB | Limit the tester network, restrict the origin source and listener, require the distribution marker and deny unmatched requests. Keep the marker out of logs. |
| EC2 and NGINX | Private subnet, Session Manager access, no open SSH, require IMDSv2. Permit 8443 only from the ALB. Bind Express to host loopback through Docker. Verify the actual proxy chain before trusting forwarded addresses. |
| RDS and files | Private Oracle listener with verified TLS, limited grants and tested recovery. Use the encrypted EBS file directory shared by both containers. A future S3 document store gets a separate adapter, bucket and IAM policy. |
| ECR and automation | Pin reviewed image digests. Scan for credentials and vulnerable packages. Limit GitHub OIDC to the approved identity. Retain a known-safe rollback artifact. |
| Email and optional adapters | Scope the sender to test identities. Verify failure behaviour. Keep paid or external AI, real push delivery and external login off unless independently implemented and reviewed. |

**Handling deletion and retention.** Before real identities are used, agree on collection purpose, readable roles, retention, deletion, backup expiry and evidence for each data category. Remove expired caches and temporary exports. Preserve audit and posted financial simulation records according to approved policy. Never treat a paper-run reset as proof of deletion. Assign a reviewer to sensitive support access and to any restoration of previously revoked access.

## 9. Respond to a security event

For a suspected leak, begin with containment. Record the affected environment and credential or component name without copying the value. Preserve restricted evidence. Distinguish a confirmed event from an unresolved alert.

| Event | Immediate containment | Safe resumption |
| --- | --- | --- |
| Credential or signing key exposure | Revoke the affected key, remove trust on every replica and revoke affected sessions. Check reuse across environments and CI. | Prove the old credential no longer works and new sessions use the correct key. Verify logs and published bundles. |
| Private data appears under the wrong account | Isolate the affected route and disable any shared cache. Preserve timing and safe build references. | Fix API scoping and client cache lifecycle. Repeat S04, S05, S13 and AWS05 with two separate synthetic customers. |
| Conflicting order or ledger record | Pause affected submissions through the authorised control. Safeguard pending work. | Reconcile using receipts and journal records. Repeat S07–S11 as applicable. Require independent review. |
| File version mismatch | Revoke availability and quarantine the exact object version. | Recheck ownership, scan result, file digest and authorisation. Repeat S12. |

### Before merging a sensitive change

- [ ] The operation has a named owner, classification, permitted caller, denied caller and test ID.
- [ ] Request schema, principal, parent relationship and current permissions are checked on the server.
- [ ] Browser and native session recovery are separate. A late result cannot reopen a previous account.
- [ ] A review, reconnect, redirect or timeout cannot silently produce a second write.
- [ ] Redacted evidence covers ordinary responses, errors, infrastructure logs and background processing.
- [ ] Any new permission, external destination, secret or storage location has an expiry or review owner.
- [ ] Security exceptions have an impact, compensating control, owner and deadline. Critical access, credential or ledger failures keep the affected release on hold.

## 10. References

### Project documents

- BIONS Developer Guide v2.0, especially sections 5–12 and 16–20. Use the later implementation reports to resolve differences in build and schema tooling.
- BIONS backend summary and guide review, updated 11 December 2026 at `62fc226`. These are dated reports. Use the selected commit and its OpenAPI document for release decisions.
- BIONS Frontend Developer Guide v1.5, sections 2, 8–12, 17, 19, 22–26 and 28.
- BIONS Mobile Developer Guide v1.3, sections 3, 7–10, 14–17.
- BIONS UX Laws Guide v1.0, especially the order review, uncertain reply and cross-device test tasks.
- BIONS Security, Integration and Deployment Guide, AWS edition v1.1, supplied for this project. Its backend status data is a dated snapshot.

### Implementation references

The standards and identifiers are linked in section 3. These references support the configuration and verification steps.

- **API and session security** — [Express security](https://expressjs.com/en/security/), [proxy trust](https://expressjs.com/en/guide/behind-proxies/), [OWASP REST](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html), [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) and [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- **Application hardening** — OWASP guidance on [TLS](https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html), [content security policies](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html), [uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [logs](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) and [secrets](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html).
- **Data services** — node-oracledb [connections](https://node-oracledb.readthedocs.io/en/latest/user_guide/connection_handling.html) and [bind variables](https://node-oracledb.readthedocs.io/en/latest/user_guide/bind.html). Firebase [project isolation](https://firebase.google.com/docs/projects/dev-workflows/general-best-practices), [Firestore rules and IAM](https://firebase.google.com/docs/firestore/security/get-started) and [rule testing](https://firebase.google.com/docs/rules/unit-tests).
- **Clients** — [Vite environment variables](https://vite.dev/guide/env-and-mode), [React Native security](https://reactnative.dev/docs/security), [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/), [Expo environment variables](https://docs.expo.dev/guides/environment-variables/), [internal distribution](https://docs.expo.dev/build/internal-distribution/) and [Android APKs](https://docs.expo.dev/build-reference/apk/).
- **Containers and release** — [Compose services](https://docs.docker.com/reference/compose-file/services/), [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/), [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use) and [remediating leaked secrets](https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/remediating-a-leaked-secret).

- **Further implementation guidance** — [OWASP authorisation](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [AWS Secrets Manager](https://docs.aws.amazon.com/secretsmanager/latest/userguide/best-practices.html) and [CloudFront API forwarding](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/add-origin-custom-headers.html).
