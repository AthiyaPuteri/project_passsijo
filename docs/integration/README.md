# Integration on localhost: start here

This folder records how the database, backend, web and mobile app were joined on one computer. It follows the two deployment guides, [v1.0](../BIONS-Security-Integration-Deployment-Guide-v1.0.md) and [AWS v1.1](../BIONS-Security-Integration-Deployment-Guide-AWS-v1.1.md). No platform is chosen yet, so only the parts that do not need one are done: sections 1, 4 to 8, 10 and 13. Sections 1 and 4 to 8 are the same in both guides. In 10 and 13 the AWS guide adds its own checks (AWS01 to AWS10) and fields, which wait for a platform.

**State on 27 December 2026:** the four parts work together on localhost, and backup, restore and going back a version are practised. **The release decision stays "Hold until reviewed"**: one check fails on the phone (S13), and some checks could not run yet.

| File | What it answers |
| --- | --- |
| [00-gaps.md](00-gaps.md) | What was missing on each side before we started, and what happened to it |
| [01-database.md](01-database.md) | Step 1: the Oracle schema |
| [02-backend.md](02-backend.md) | Step 2: the API and the worker |
| [03-web.md](03-web.md) | Step 3: the web app on the real backend |
| [04-mobile.md](04-mobile.md) | Step 4: the phone app on the real backend |
| [05-gateway-and-security.md](05-gateway-and-security.md) | Step 5: one HTTPS address, and the security controls |
| [06-acceptance.md](06-acceptance.md) | The results of S01 to S16 |
| [07-release-record.md](07-release-record.md) | The release record, open risks, and what a platform adds |

## Progress

| Step | State | Date |
| --- | --- | --- |
| Read both guides and take out the localhost plan | Done | 27 Dec 2026 |
| Check what is missing on all sides | Done | 27 Dec 2026 |
| 1. Database | Done | 27 Dec 2026 |
| 2. Backend | Done | 27 Dec 2026 |
| 3. Web | Done, also in a real browser over HTTPS, except the terms step for new customers (needs an approved text) | 27 Dec 2026 |
| 4. Mobile | Works in Expo Go on an emulator; not tried on a real phone or in an APK | 27 Dec 2026 |
| 5. HTTPS gateway and security | Done; all leaked secrets replaced. On another computer, check [`HOST` in `backend/.env`](05-gateway-and-security.md#the-apis-own-address) | 27 Dec 2026 |
| 6. Acceptance S01 to S16 | Partly; see [06-acceptance.md](06-acceptance.md) | 27 Dec 2026 |
| 7. Backup, restore and going back a version, on localhost | Done; see the [runbook](../runbooks/backup-restore.md) | 27 Dec 2026 |
| 8. Platform (hosting, public TLS, backups outside this computer) | Not started: no platform chosen | |

When you finish more work, add a dated line under "Log" in that step's file and update this table and [06-acceptance.md](06-acceptance.md).

## How the parts connect

```
 Browser  ──>  https://localhost  (gateway: web pages, and /api passed on)
                      │
 Phone    ──────────> API (port 3000)  ──>  Oracle  <──  Worker (port 3101)
                      │                                    │
                      ├──> Mailpit (sign-in codes)  <──────┘──> ClamAV (file scans)
                      │
                      └──> Google Gemini, on the internet (only the learning assistant)
```

- Oracle is the only source of truth. The web and the phone never talk to each other or to Oracle.
- In this setup neither app uses mock data or Firebase.
- The learning assistant is the only part that sends something out of this computer: see [05](05-gateway-and-security.md#what-the-learning-assistant-sends-out).

## Run everything

First-time setup (Docker, Oracle, `backend/.env`) is in the [root README](../../README.md), steps 1 to 6. All commands are for PowerShell, from the project folder.

**1. Start the containers** and wait until `docker ps` says `(healthy)`:

```powershell
docker start oracle-alp bions-mailpit bions-clamav
```

**2a. For development:** the API, the worker and the web in three terminals.

```powershell
npm --prefix backend run dev
```

```powershell
npm --prefix backend run worker:dev
```

The web needs these settings in `frontend/.env.development.local`, and then `npm --prefix frontend run dev`. Open http://localhost:5173.

```
VITE_API_MODE=real
VITE_API_BASE_URL=/api/v1
VITE_APP_ENV=development
VITE_ENABLE_ORDER_SUBMISSION=true
VITE_ENABLE_ORDER_CANCEL=true
VITE_ENABLE_RUN_RESET=true
VITE_ENABLE_TRANSFERS=true
```

Do not put them in `frontend/.env.local`: the tests read that file too, and then 17 web tests fail.

**2b. Or like on a server:** everything behind one HTTPS address. Stop the terminals of 2a first.

```powershell
npm --prefix frontend run build:gateway
```

```powershell
docker compose -f infra/compose.yml up -d --build
```

Open https://localhost. The browser warns once, because this computer signed the certificate itself. A real phone cannot use this setup: its ports are open for this computer only.

**The learning assistant** is on in 2b and off in 2a; for 2a, add `VITE_ENABLE_AI=true`. Without a `GEMINI_API_KEY` in `backend/.env` its button shows, but questions that need Gemini fail with `503 AI_PROVIDER_ERROR`.

**3. The phone:** see [04-mobile.md](04-mobile.md).

**4. Stop:**

```powershell
docker compose -f infra/compose.yml down
```

```powershell
docker stop oracle-alp bions-mailpit bions-clamav
```

Sign-in codes arrive in Mailpit: http://localhost:8025.

## Check that the parts fit together

`test:acceptance` signs in as a browser and as a phone at the same time and walks through sign-in, an order, a lost reply, a cancel and signing out a device. It needs the API, the worker, Mailpit and the web address to be running. It only runs against this computer, and every run leaves two test customers (`uji.…`) in the database.

Against the development web (2a):

```powershell
npm --prefix backend run test:acceptance
```

Against the gateway (2b), the script must trust the certificate of this computer. Copy the certificate authority out of the gateway once (the file is ignored by Git):

```powershell
docker compose -f infra/compose.yml cp web:/data/caddy/pki/authorities/local/root.crt backend/var/gateway-ca.crt
```

```powershell
$env:NODE_EXTRA_CA_CERTS = "$PWD/backend/var/gateway-ca.crt"; npm --prefix backend run test:acceptance -- https://localhost
```

`NODE_EXTRA_CA_CERTS` adds this one authority for Node. Do not switch certificate checks off instead (`curl -k`, `NODE_TLS_REJECT_UNAUTHORIZED=0`): then the check proves nothing about TLS. If you delete the volume `bions_gateway-data`, the gateway makes a new authority and you must copy it again.

Expected: `Acceptance checks passed: 8 of 8` for the first address and `9 of 9` for the gateway.

`restore-check` proves that a backup can be restored, in a separate copy: see the [runbook](../runbooks/backup-restore.md).

## Names in the guides that differ here

| The guides say | This project uses |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | `EXPO_PUBLIC_API_BASE_URL`, without `/api/v1` |
| `FILES_ROOT` | `FILE_STORAGE_DIR` |
| `GET /documents/{id}/file` | `GET /documents/{id}/download` |
| 128 API operations | 144 |
| `mobile/` | `mobile/bions-mobile/` |
| (not mentioned) | `VITE_API_MODE=real`. Without it a production build does not use the real backend |
| (not mentioned) | The four `VITE_ENABLE_…` write switches, off by default |
| Schema changes with a migration tool | A generator, see [decision 0001](../decisions/0001-schema-generator-not-flyway.md) |
