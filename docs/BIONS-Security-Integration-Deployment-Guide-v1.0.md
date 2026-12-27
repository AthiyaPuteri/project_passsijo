# BIONS security, system integration and deployment guide

**Version 1.0 · 27 December 2026 · Paper trading · JavaScript**

The first release should let a tester sign in on two devices, place one simulated order on a phone and find that same order in a browser. If the phone loses the reply, the tester should be able to check the result without buying twice.

**Release recommendation** — Deploy the real Express API, its background worker and an isolated Oracle database in **TEST** first. Use fictional identities, controlled mailboxes and virtual money. Keep **Simulasi — menggunakan uang virtual** visible on every screen, including sign-in, errors and confirmation sheets. A real backend still runs a simulation. Live trading, bank connections and real withdrawals are outside this release.

**How to use this guide** — The tables describe the project contract and proposed release checks. The commands are examples to reconcile with the chosen repository revision. No running service, cloud account or signed application was inspected for this edition.

| If you are working on… | Start here | What to produce |
| --- | --- | --- |
| Choosing a release | [Release baseline](#1-release-baseline) and [Architecture](#2-architecture) | Named build and environment |
| Security review | [Standards](#3-security-standards) and [Controls](#4-security-controls) | Owners, tests and evidence |
| Web and mobile | [Sessions](#5-sign-in-and-sessions) and [REST integration](#6-rest-integration) | Two clients using one contract |
| Test data | [Firebase handoff](#7-firebase-handoff) | Isolated fixtures and a clean API build |
| Deployment | [Local checks](#8-local-checks) and [TEST deployment](#9-test-deployment) | Working web URL, API, worker and signed preview |
| Release decision | [Acceptance tests](#10-acceptance-tests) and [Promotion](#11-release-and-promotion) | Evidence and release decision |
| Service problems | [Operations](#12-operations-and-recovery) and [Release record](#13-release-record) | Containment, recovery and sign-off |
| Original material | [References](#14-references) | Project and external sources |

### First deployment checklist

- [ ] Confirm the release commit, check the earlier secret rotation and compare both clients with the same API specification.
- [ ] Prepare isolated Oracle data, a private file directory and test mailboxes. Confirm the scanner before enabling uploads.
- [ ] Run the API and worker. Verify database readiness and a completed background job.
- [ ] Publish the React build behind HTTPS. Install a signed mobile preview pointed at the same TEST host.
- [ ] Prove one order appears on both clients. Repeat with a lost reply and verify one hold.
- [ ] Save redacted evidence, the rollback version and the release decision in section 13.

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

## 2. Architecture

```mermaid
flowchart TD
    Web["React web"] -->|HTTPS| Edge["HTTPS gateway"]
    Phone["React Native"] -->|HTTPS| Edge
    Edge -->|UI routes| Files["Static web build"]
    Edge -->|/api/v1| API["Node.js and Express"]
    API --> DB[("Private Oracle database")]
    Worker["Background worker"] --> DB
    API --> Docs["Private file storage"]
    Worker --> Docs
    Worker --> Scan["Private malware scanner"]
    Worker --> Mail["Controlled email service"]
```

A reverse proxy is the public entry point. It serves the web application and sends API requests to Express. Mobile uses the same API address. Firebase is outside this diagram because the deployed product has no dependency on the fixture store.

| Component | Owns | Boundary |
| --- | --- | --- |
| React web and React Native | Screens, input feedback, review, display and platform storage | Never connect to Oracle or decide a balance, role, fee, fill or settlement. |
| Shared JavaScript package | API field validation, money formatting, status labels, operation names and error mapping | Pass in platform-specific transport and storage. Keep DOM, navigation, cookies and SecureStore outside shared logic. |
| Express API | Identity, authorisation, input limits, business rules, transactions, receipts and audit records | Verify every protected request, even when the button was hidden in the client. |
| Oracle | Accounts, runs, holds, orders, fills, journals, sessions, receipts and queued work | The authoritative record. Use separate deployment and runtime privileges. |
| Worker | Market feed, matching, reconciliation, settlement, messages, files and data checks | Run continuously. No public listener. Monitor progress separately from API health. |
| Optional services | Mail, scanning and future educational AI | Use limited credentials and bounded timeouts. A failure must have an explicit state. |

Keep REST as the first integration. Socket.IO is optional for live display. If adopted later, authenticate the connection, authorise each subscription, handle revocation and reconnects, and refresh the authorised REST record after a missed event. A socket notification never authorises or confirms a trade.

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
- New customer devices and every staff login require the documented email challenge. A `202` is still unauthenticated. The reviewed flow ends after five failed codes and requires a fresh login for a new code. Load `GET /me` and verify current roles before showing private screens.
- **Staff access gap.** NIST SP 800-63B-4 excludes email from out-of-band authentication. Keep the existing challenge for the controlled demo. Before opening privileged access to real users, require a reviewed phishing-resistant method such as WebAuthn passkeys or security keys, with tested enrolment, recovery and revocation. This is a proposed release requirement.
- Verify the access token signature using approved algorithms and keys, configured issuer, audience and expiry. Validate session and user identifiers against current server state. The guides describe 15-minute access tokens and a seven-day session by default. Use the returned expiry fields for display and enforce expiry on the server. Store refresh tokens as hashes on the server, rotate on use and revoke the affected session family on confirmed reuse.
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

## 7. Firebase handoff

**Recommended option** — Use Firestore only if the team needs shared, editable fictional data. A local JSON fixture is sufficient for a static screen. For the shared option, keep Firestore behind a separate lab export tool. The product apps continue to use Express.

| Mode | Data path | Proof |
| --- | --- | --- |
| Design lab | Isolated Firestore → validated JSON export → separate mock adapter | Visible mock label. No BIONS login, trading or live API tokens. |
| Integrated TEST | Web and native → Express → isolated Oracle | A new order appears on both devices, has a server receipt and survives restart. |
| PAPER_PROD | Approved release clients → protected Express → separate private Oracle | No fixture endpoint, demo credentials, mock toggle or automatic fallback. |

### Set up and retire the mock safely

1. Create a separate Firebase project or emulator. Use collections such as `fixtures/market-01` for fictional symbols, names and display prices. Keep emails, passwords, tokens, account identifiers, transaction histories and statements out of it.
2. Give a dedicated exporter read-only access under Google Cloud IAM. Keep its identity off both clients. Firestore server libraries use IAM and bypass Firebase Security Rules. Limit editors separately.
3. For this **export-only** project, deny all client access with the complete rules below. Remove other permissive matches. Test rules in the emulator and test IAM separately in the sandbox. These rules would block the separate classroom savings-goal app, which needs its own project and owner-scoped rules.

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

4. Export only allowlisted fields. Validate the fixture against the shared response schema. Record the dataset version and expiry. To repeat the scenario with Oracle, enrol an equivalent synthetic customer through approved TEST setup. Never copy fixture balances or fabricated orders directly into ledger tables.
5. Build both clients with the real API adapter. Inspect the release bundles for fixture URLs, Firebase lab settings, development menus and example credentials. Start with clean, environment-specific state. Preserve any unresolved real API receipts during upgrades.
6. Demonstrate that the product works with Firebase unavailable. Then simulate an unavailable API in TEST. Both clients should report service unavailability or a clearly labelled stale read, block new trades and offer status recovery. No fixture value may replace a real response.
7. Remove obsolete lab access, delete expired fixtures and document the owner. A Firebase identity has no authority over a BIONS account.

## 8. Local checks

Use the selected revision's commands if script names differ. These examples assume a repository with `backend/`, `frontend/` and `mobile/`, each with its own npm lockfile. With npm workspaces, install once at the root and run the equivalent workspace scripts.

**First terminal, repository root.** Check the target and scripts before starting a service. Provision a disposable DEV schema using the checked-out instructions. Set up Mailpit or a controlled mailbox for new-device codes. Start ClamAV if exercising uploads.

```bash
set -eu
git rev-parse HEAD
node --version
npm --version
test -r backend/docs/openapi.yaml
sha256sum backend/docs/openapi.yaml
cd backend
npm ci
npm run
npm run check:openapi
npm run db:check
npm run dev
```

**Other terminals.** Start each row from the repository root after the configuration is ready.

| Terminal | Command | Expected result |
| --- | --- | --- |
| Worker | `cd backend && npm run worker:dev` | Independent worker connects to the same DEV schema. |
| Web | `cd frontend && npm ci && npm run dev` | Vite serves the SPA. The proxy preserves `/api/v1`. |
| Mobile | `cd mobile && npm ci && npx expo start` | A compatible development client can reach Express. |
| Private health | `curl -fsS http://127.0.0.1:3000/health/ready` | The documented readiness check succeeds. Verify its actual path first. |

On Windows PowerShell, use `Get-FileHash backend/docs/openapi.yaml -Algorithm SHA256` for the checksum and `curl.exe` for curl examples. The server deployment examples assume a Linux shell.

- The local website usually uses `http://localhost:5173` and Vite preview uses `http://localhost:4173`. List only the exact origins needed for DEV. Serve the release through the gateway.
- The Android emulator can use `10.0.2.2` to reach its host. A physical phone's localhost points to itself. Prefer approved HTTPS or trusted USB forwarding in development. Never ship a cleartext exception or publish Metro, Mailpit or Oracle for a demo.
- Sign in separately on both clients. Check the identity, environment, selected account and active run. Start with a read. Move to a controlled order only after both clients display consistent server data.

## 9. TEST deployment

### 9.1 Prepare the infrastructure

This is a **proposed single-host deployment** for the first demonstration. It uses a Linux VM, Caddy on the host, Docker Compose for two processes, a private managed Oracle service and external protected dependencies. It fits a small test team. The VM is a single point of failure. Reassess redundancy, capacity, ownership and recovery before wider use.

| Prepare | Required result |
| --- | --- |
| Host and DNS | Patch the host, enable time synchronisation, restrict administrator access and register a test hostname. Replace `trade-test.example.com` everywhere with a domain you control. |
| Network | Restrict test access to reviewers through an approved VPN or gateway policy. Permit certificate validation as required. Keep management, port 3000, Oracle, scanner and mail administration private. Restrict outbound connections to required destinations. |
| Credentials | Use named staff accounts with MFA for hosting, registry, Git and Expo. Give deployment automation short-lived, environment-specific permissions where possible. |
| Oracle | Create a separate TEST database or protected schema. Take a backup before changes. Apply reviewed compatible SQL once with migration credentials and verify reference data, including the market calendar. |
| Files and email | Prepare an encrypted, non-public durable directory shared by the API and worker. Route verification email to approved test inboxes. Verify that a tester can retrieve a code without exposing a shared mail dashboard. |
| Monitoring | Collect redacted API logs, worker heartbeat, database health, backlog age and data-check results. Assign a person to respond before exposing the demo. |

### 9.2 Set the configuration

**Web build inputs** — Set these values in the web build environment. Parse booleans explicitly. In JavaScript, `Boolean("false")` evaluates to true.

```dotenv
VITE_API_BASE_URL=/api/v1
VITE_APP_ENV=TEST
VITE_ENABLE_AI=false
VITE_ENABLE_PUSH=false
```

**Mobile preview input** — Set this in the selected Expo preview environment before building the app.

```dotenv
EXPO_PUBLIC_API_URL=https://trade-test.example.com/api/v1
```

Treat `VITE_*` and `EXPO_PUBLIC_*` values as public. Reject a missing or unapproved API base at build time. Use distinct mobile identifiers and separate update channels for TEST and PAPER_PROD. A changed server environment file cannot change the URL inside an installed build.

**Private runtime values** — Verify names against the checked-out configuration parser. Use a secret manager to supply required values. Never copy these into the previous two blocks.

| Input | TEST value or handling |
| --- | --- |
| `NODE_ENV`, `BIONS_ENV`, `TZ` | `production`, `TEST`, `UTC` |
| `HOST`, `PORT` | `0.0.0.0` and `3000` inside the API container. Publish only to host loopback. |
| `CORS_ORIGINS` | `https://trade-test.example.com` with no path or trailing slash. No wildcard. |
| `TRUST_PROXY` | `1` only for the illustrated one-hop topology with direct API access blocked. Re-evaluate if adding a CDN or load balancer. Avoid `true`. |
| `DB_USER`, `DB_PASSWORD`, `DB_CONNECT_STRING` | Restricted TEST identity and verified private connection. Configure pool limits, queue timeout and call timeout for both processes. |
| `JWT_SECRET_HEX`, `JWT_ISSUER`, `JWT_AUDIENCE` | Unique TEST values consistent across clients' API instances. Use the server's approved signing-key requirements. |
| `FILES_ROOT`, `UPLOADS_ENABLED`, `PUSH_ENABLED` | `/var/lib/bions/files`, `false` and `false` for the initial smoke test. Enable uploads only after scanner validation. |
| Mail, scanner and other adapters | Set the release-specific switches, verified TLS and credentials. Confirm actual delivery. Do not invent configuration names or enable a stub. |

### 9.3 Build and check the artifacts

Use a clean, trusted CI runner. These examples assume Bash and the project script names. Set the web inputs from section 9.2 before building. Test the exact image intended for deployment. The image build context and `NODE_IMAGE` argument below follow the backend guide's Dockerfile example. Adjust them if the selected Dockerfile differs. Check that it takes the specification from **`backend/docs/openapi.yaml`** and includes runtime fonts, templates and the schema manifest.

```bash
set -eu
commit="$(git rev-parse HEAD)"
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
  test -s dist/index.html
)
: "${NODE_IMAGE:?Set the tested Node image including its digest}"
docker build --file backend/Dockerfile \
  --build-arg NODE_IMAGE="$NODE_IMAGE" \
  --tag "bions-backend:$commit" .
```

Exclude private files, `.env` files, wallets, uploads and Git history from the Docker context. Scan the repository and final image for secrets, then scan dependencies and operating-system packages for known vulnerabilities. Run the image as a non-root user. Publish the reviewed image to the approved private registry, record its immutable `@sha256:…` reference, and archive the web build with its checksum. A local tag alone cannot identify the deployed bytes.

Run the following in an **isolated CI TEST job** with a disposable schema, the scanner available, and the Bruno collection pointed at the candidate API image. Verify that the integration fixtures and contract run cannot interfere with each other. Use separate fresh schemas or reset only disposable test fixtures as documented.

```bash
set -eu
cd backend
export INTEGRATION_REQUIRED=true
npm run test:integration
npm run test:contract
npm run check:data
```

Record which suites actually ran. Use a protected runner for integration credentials. Never attach private credentials to code from an untrusted pull request.

### 9.4 Start the API and worker

The following `compose.test.yaml` is a reference for a host with an external Oracle service. It starts no database, scanner or mail server. It assumes a single Node image with a working directory containing `src/server.js` and `src/worker.js`. Check the packaged files, runtime user, Node path, required writable paths and shutdown time before adoption.

```yaml
x-runtime: &runtime
  image: "${BIONS_IMAGE:?Supply the reviewed registry image by digest}"
  entrypoint: ["node"]
  restart: unless-stopped
  init: true
  stop_grace_period: 45s
  security_opt:
    - "no-new-privileges:true"
  cap_drop: ["ALL"]
  environment:
    NODE_ENV: production
    BIONS_ENV: TEST
    TZ: UTC
    FILES_ROOT: /var/lib/bions/files
  volumes:
    - type: bind
      source: /srv/bions-test/private-files
      target: /var/lib/bions/files
      bind:
        create_host_path: false

services:
  api:
    <<: *runtime
    env_file: /run/bions-test/api.env
    command: ["src/server.js"]
    ports:
      - "127.0.0.1:3000:3000"
  worker:
    <<: *runtime
    env_file: /run/bions-test/worker.env
    command: ["src/worker.js"]
```

- Pre-create the private-files directory for the image's non-root user. Keep it outside the web root. Configure any required wallet as a separate read-only mount.
- In this TEST example, a trusted host process renders the service-specific env files under `/run` with restricted permissions. Repopulate them securely after restart. Keep the Docker daemon and host administrator access restricted. Environment variables are visible to privileged operators. Prefer native secret mounts if the adapter supports them.
- Set `BIONS_IMAGE` to the approved registry digest in the deployment environment. Verify the image identity and the independent Oracle target before starting either service. Ensure any previous worker is drained or compatible with overlapping job leases. The example 45-second grace period must exceed the measured shutdown budget.

```bash
set -eu
: "${BIONS_IMAGE:?Supply a registry image digest}"
if ! [[ "$BIONS_IMAGE" =~ ^[^[:space:]@]+@sha256:[0-9a-f]{64}$ ]]; then
  echo "Use a registry image with a complete SHA-256 digest" >&2
  exit 1
fi
docker compose -p bions-test -f compose.test.yaml config --quiet
docker compose -p bions-test -f compose.test.yaml pull
docker compose -p bions-test -f compose.test.yaml up -d api
curl -fsS --retry 8 --retry-connrefused --retry-delay 3 \
  http://127.0.0.1:3000/health/ready
docker compose -p bions-test -f compose.test.yaml up -d worker
docker compose -p bions-test -f compose.test.yaml ps
```

The commands stop on a failed check. Investigate any partial rollout before resuming. Inspect the last worker tick and demonstrate one completed job. A running container is insufficient evidence. Keep health routes internal and log only safe diagnostics. Never print expanded Compose configuration in CI.

### 9.5 Serve the web build over HTTPS

Put only the contents of `frontend/dist/` in a versioned web directory. Point `/srv/bions-web/current` at the approved version. The following Caddyfile assumes Caddy runs **on the host** and reaches the API on host loopback.

```caddyfile
trade-test.example.com {
    root * /srv/bions-web/current
    header {
        X-Content-Type-Options nosniff
        Referrer-Policy no-referrer
        -Server
    }

    @api path /api /api/*
    @internal path /health /health/* /docs /docs/* /metrics /metrics/*
    @ui method GET HEAD
    route {
        handle @internal {
            respond 404
        }
        handle @api {
            reverse_proxy 127.0.0.1:3000
        }
        handle /assets/* {
            file_server
        }
        handle @ui {
            header Cache-Control "no-cache"
            header Content-Security-Policy "default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
            try_files {path} /index.html
            file_server
        }
        handle {
            respond 404
        }
    }
}
```

Replace the hostname. Verify every private endpoint in the selected revision and disable public Swagger, metrics and debug routes at the application too. The sample CSP assumes self-hosted assets. Test a report-only version first, especially for charts, then enforce the reviewed policy. Apply `no-store` to private responses in Express. Review gateway error logging for receipt paths and sensitive headers.

Use Caddy's managed HTTPS with working DNS, a permitted certificate challenge and durable certificate storage. For a restricted network, use an approved DNS challenge or a certificate chain trusted by all test devices. Apply the tester access restriction at the network boundary before starting the site. This Caddyfile alone allows access from any address that can reach it. Do not bypass certificate checks. Introduce HSTS after verifying renewal and HTTPS coverage for the intended domain.

```bash
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
```

After successful validation, use the approved service manager to start or reload the gateway. Test a real nested UI URL, a missing asset and an unknown `/api/v1/` path. The UI should survive a refresh. Missing assets and API paths must never return the SPA shell. Check login, cookie attributes, refresh and logout through the final hostname.

### 9.6 Distribute the mobile preview

Use the existing Expo project if the team uses Expo. The mobile guide defines a `preview` profile with internal distribution and an Android APK. Confirm project ownership, app identifiers, signing access, environment and build profile. Restrict internal build links to authorised testers and disable unauthenticated access. Protect signing and update credentials separately.

```bash
set -eu
cd mobile
npm ci
npx expo install --check
npx expo-doctor
npm run test:jest
```

After review, the approved build operator can run the following from `mobile/` using the team's pinned EAS CLI. Each command starts a remote build and may consume quota. Use only the platforms in scope.

```bash
set -eu
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform ios --profile preview
```

Install the Android APK on a physical phone. For iOS use the approved provisioning and registered test devices or a separate TestFlight workflow. Cold-start with Metro stopped, verify the API hostname, sign in and run section 10. Record the build IDs. A web preview or JavaScript export cannot verify native storage or release signing.

For later store distribution, use the approved production profile and signing process. Use an Android App Bundle for the Play track and the corresponding signed iOS build for Apple distribution. Review permissions, privacy disclosures, update compatibility and staged rollout before submission. The classroom demo requires no public store release.

## 10. Acceptance tests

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

### Example of a release-blocking result

The phone displays **Order berhasil** immediately after a timeout. The web client finds a single accepted order, and the database is consistent. **Fail S08.** The phone claimed a result without evidence. Change the phone to show **Hasil belum diketahui**, preserve the reference, offer **Periksa status** and verify the original receipt before changing the message. Repeat the test with an original rejection too.

## 11. Release and promotion

### Continuous integration and delivery

1. **Pull request.** Require review, a committed lockfile, lint, secret scanning, unit tests, API tests, contract validation and client tests. Review permissions on workflows and pin third-party actions to reviewed commit SHAs.
2. **Trusted integration job.** Run the isolated Oracle, scanner, contract, worker and data tests. Keep deployment permissions away from untrusted code. Publish redacted results and record explicit skip counts.
3. **Package.** Produce an image digest, dependency inventory, web checksum, schema change record and mobile build IDs. Check for exposed secrets and vulnerable packages in the finished artifacts. Assign each material finding a disposition and owner.
4. **TEST.** Apply compatible database additions first. Deploy the API, worker, web and mobile in that order. Keep the previous compatible artifacts available. Validate old and new mobile versions. Complete the relevant S01–S16 checks.
5. **Review.** Have a second authorised reviewer inspect the evidence and open risks. Serialize releases to each environment. Keep deployment credentials separate from development and build credentials.
6. **PAPER_PROD.** Promote the tested backend digest. When public build settings differ, build the production web and native variants from the same reviewed commits, identify their new checksums and retest the actual candidates. Roll out gradually. Remove old schema objects only after old processes and supported clients no longer need them.

### Decide what can be released

| Milestone | Minimum evidence | Stop when |
| --- | --- | --- |
| CP3 web demo | React repository and README, prototype comparison, real login and REST calls, main workflow tests, accessible demo URL and redacted screenshots or recording | The core flow is mocked, the worker is stalled, private data leaks or a submission can be duplicated. |
| Internal mobile demo | Signed installable preview, device/OS record, same-user order comparison, lost-reply check and logout test | The build depends on Metro, points to the wrong environment or cannot protect and revoke a session. |
| Wider paper release | Applicable checks pass, including D04 evidence. Approved hosting, privacy, retention, stronger staff access, tested support/recovery, backup restoration and incident coverage. | A material access, secret, ledger, recovery or release-integrity risk remains unresolved. |

A controlled demo can record a limitation outside its agreed scope, such as an untested iOS build or disabled optional feature. Label it clearly. Do not describe a partial demo as production readiness. These are proposed project gates. Obtain a separate privacy and legal review for any use of real customer identities.

## 12. Operations and recovery

### Know what to monitor

| Signal | Initial response |
| --- | --- |
| Liveness and readiness | A live process can still have an unavailable database. Remove unready instances from traffic. Check schema, connectivity and pool pressure before restarting repeatedly. |
| Worker progress | Alert on an overdue heartbeat, oldest pending item, missed settlement, expired job lease or repeated failure. Check the job’s last successful run and the age of its oldest pending item. |
| Trading integrity | Treat an unbalanced journal, duplicate hold, unexplained negative availability or a duplicate settlement as an immediate incident. |
| Authentication | Review unusual login failures, refresh reuse, staff role changes, repeated code requests and session revocations. Preserve request references without secret values. |
| Dependencies | Watch file-scan age, document failures, mail delivery, disk capacity, certificate expiry and backup freshness. Disable the affected feature when its security checks cannot run. |

Measure normal latency, task frequency and volume in TEST. Set alert thresholds, coverage hours and escalation contacts before promotion. A request ID connects a client error to a safe server record. An idempotency key identifies a business intent. Avoid logging the latter as a correlation ID.

### Respond to an incident

1. Record time in UTC, environment, operator, release IDs and the user-visible symptom. Preserve redacted evidence. Consult the release's `docs/runbooks/incident.md` if present.
2. Contain only the affected activity. The documented `ORDER_SUBMISSION` switch blocks new orders while cancellation, matching and settlement continue. `SIMULATED_TRANSFERS`, `UPLOADS` and `COMMUNITY_POSTING` are separate. If matching itself is unsafe, escalate for a separate controlled pause.
3. An authorised operator records the reason and incident reference. For credential exposure, revoke credentials and affected sessions, rotate secrets, verify the old credentials are unusable and inspect access history. Involve the designated privacy and security owners when data may have been exposed.
4. Compare receipts, orders, holds, fills, journals, outbox work and settlement. Preserve uncertain outcomes for investigation. Never manually mark an order successful or edit a posted journal to clear an alert.
5. Repair or roll back, rerun affected tests, check data consistency and review monitoring. Reopen the capability deliberately. Record impact, recovery time, remaining work, owner and deadline.

### Roll back without losing a trade

| Failure | Recovery action | Verify before reopening |
| --- | --- | --- |
| Web regression | Switch back to the previous versioned static directory. Keep recovery references. | Refresh a nested page, restore the session and read an existing order. |
| API or worker regression | Pause affected writes. Drain or safely stop job claims. Restore the previous compatible API and worker digest with current valid secrets. | Readiness, worker progress, receipt reconciliation and data checks pass. |
| Mobile regression | Halt rollout and disable the unsafe action server-side. Keep compatibility for installed builds and release a corrected signed version. | Old and new clients can still sign out and check pending requests. |
| Incompatible schema | Stop promotion. Use an approved forward repair if the previous code cannot read the new schema. | Check constraints, triggers, data and both process versions before reopening. |
| Data loss or corruption | Invoke the approved database recovery plan. Restore to an isolated target first. Account for writes after the restore point before switching traffic. | Validate the ledger, files, sessions and outbox. Prevent replay of old notifications or revoked sessions. |

### Quick troubleshooting

| Symptom | First check | Safe next step |
| --- | --- | --- |
| Login works but refresh returns `403 ORIGIN_NOT_ALLOWED` | Compare the final browser origin with `CORS_ORIGINS`. Check cookie path, Secure and proxy scheme. | Fix the exact origin or HTTPS setup. Keep cookie protections enabled. |
| An API call returns HTML | Look at the response type and the gateway route that handled the call. | Route `/api` before the web fallback and preserve the full prefix. Reconcile any uncertain write. |
| The phone cannot connect but the browser works | Check the URL baked into the installed build, device DNS, certificate trust and VPN reachability. | Correct the preview configuration and build again. |
| Orders stay pending | Check worker heartbeat, the trading calendar, quote freshness and service switches. | Reconcile the original order. Avoid creating another one. |
| Uploaded files always fail | Check scanner connectivity, worker scan jobs and the shared private directory. | Keep downloads blocked until a clean usable result is available. |

**Recovery rehearsal** — The service owner sets a recovery time objective, or maximum acceptable outage, and a recovery point objective, or maximum acceptable data loss. Back up Oracle and the related private files with encryption and separate access controls. Restore them together in an isolated environment with outbound email, pushes and worker execution disabled. Validate the data, then test selected jobs under controlled conditions. Compare measured results with both objectives and repeat after material storage or schema changes.

## 13. Release record

Copy this section into each release ticket. Use evidence links with appropriate permissions. Do not attach credentials or unredacted browser network captures.

| Field | Record |
| --- | --- |
| Release, target, date and owner | |
| Approved backend, web, shared and mobile commits | |
| API specification checksum and compatible app versions | |
| Image digest, web checksum and signed mobile build IDs | |
| Oracle environment, schema change and restore evidence | |
| Gateway hostname, TLS and cookie checks | |
| Secret rotation evidence and reviewer | |
| Worker heartbeat and completed job reference | |
| S01–S16 results, skipped scope and evidence | |
| Open risks, named owners and deadlines | |
| Rollback artifacts, operator and escalation contact | |
| Decision and independent reviewer | Hold until reviewed |

**Individual check record** — Test ID · build · device or browser · synthetic preconditions · expected result · actual result · pass/fail/blocked/not run · redacted evidence · owner · next action.

## 14. References

### Project documents

- BIONS Developer Guide v2.0, especially sections 5–12 and 16–20. Use the later implementation reports to resolve differences in build and schema tooling.
- BIONS backend summary and guide review, updated 11 December 2026 at `62fc226`. These are dated reports. Use the selected commit and its OpenAPI document for release decisions.
- BIONS Frontend Developer Guide v1.5, sections 2, 8–12, 17, 19, 22–26 and 28.
- BIONS Mobile Developer Guide v1.3, sections 3, 7–10, 14–17.
- BIONS UX Laws Guide v1.0, especially the order review, uncertain reply and cross-device test tasks.

### Implementation references

The standards and identifiers are linked in section 3. These references support the configuration and verification steps.

- **API and session security** — [Express security](https://expressjs.com/en/security/), [proxy trust](https://expressjs.com/en/guide/behind-proxies/), [OWASP REST](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html), [sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) and [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
- **Application hardening** — OWASP guidance on [TLS](https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html), [content security policies](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html), [uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [logs](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) and [secrets](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html).
- **Data services** — node-oracledb [connections](https://node-oracledb.readthedocs.io/en/latest/user_guide/connection_handling.html) and [bind variables](https://node-oracledb.readthedocs.io/en/latest/user_guide/bind.html). Firebase [project isolation](https://firebase.google.com/docs/projects/dev-workflows/general-best-practices), [Firestore rules and IAM](https://firebase.google.com/docs/firestore/security/get-started) and [rule testing](https://firebase.google.com/docs/rules/unit-tests).
- **Clients** — [Vite environment variables](https://vite.dev/guide/env-and-mode), [React Native security](https://reactnative.dev/docs/security), [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/), [Expo environment variables](https://docs.expo.dev/guides/environment-variables/), [internal distribution](https://docs.expo.dev/build/internal-distribution/) and [Android APKs](https://docs.expo.dev/build-reference/apk/).
- **Hosting and release** — [Caddy HTTPS](https://caddyserver.com/docs/automatic-https), [SPA and API routing](https://caddyserver.com/docs/caddyfile/patterns), [Caddy commands](https://caddyserver.com/docs/command-line), [Compose services](https://docs.docker.com/reference/compose-file/services/), [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/), [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use) and [remediating leaked secrets](https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/remediating-a-leaked-secret).
