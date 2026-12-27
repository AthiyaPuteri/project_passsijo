# Step 2: backend

**State: done on localhost.** The API and the worker run from source and from the Docker image.

## What changed

| Change | Why | Where |
| --- | --- | --- |
| A limit per signed-in user: 120 changes and 1,200 reads a minute. Above it: `429 TOO_MANY_REQUESTS` with `Retry-After`, and nothing is carried out | Guide section 4 and S14 | `src/middleware/rateLimit.js`, `src/app.js`, settings `USER_WRITES_PER_MIN` and `USER_READS_PER_MIN` |
| Test: Oracle loses the connection while saving an order, once saved and once not saved | S09 and decision D04 | `test/integration/recovery.test.js` |
| A holding's value is "old" only while the market trades | The portfolio was marked old every evening | `src/modules/portfolio/performance.service.js` |
| The example settings listen on this computer only | Guide section 4 | `.env.example` |
| `npm run test:acceptance` | Checks the parts together | `scripts/acceptance.js` |
| The tests keep their files in `var/files-test` | A test run deleted files of DEV: see B8 in [00-gaps.md](00-gaps.md#backend) | `src/config.js` |
| Restore check | S16 | `scripts/restore-check.js`, `infra/restore-check.yml` |

The API description (`docs/openapi.yaml`) stays at version 0.11.0 with 144 operations. Only explanations changed, so its checksum changed too; see [07-release-record.md](07-release-record.md).

Refreshing a session has no limit of its own on purpose: refusing it would sign people out. Limit it per address at the gateway once there is a server.

**Shortcut to know about:** the limits are counted in the memory of one API process. With two processes each counts on its own, so a shared store is needed then ([decision 0009](../decisions/0009-production-topology-open.md)).

## Checks on 27 December 2026

| Check | Result |
| --- | --- |
| `npm run lint` | PASS |
| `npm run test:unit` | PASS: 351 |
| `npm run test:api` | PASS: 171 |
| `npm run test:integration` | PASS: 148 in 19 files, with ClamAV |
| `npm run check:openapi` | PASS: 144 operations, 144 routes |
| `npm run test:contract` against the container | PASS: 26 of 26 requests |
| Live: 130 changes in a row by one user | 120 handled, 10 refused with `429` |
| Live: worker stopped, killed and started again | The waiting message was sent after the start, and every message exactly once |
| The version from before the integration put back, and then the new one again | PASS: `test:acceptance` 9 of 9 on both; sessions and orders kept |
| Live: file uploaded while the scanner was away | It waited, nobody else could open it, and it became available after the scan |

## Log

- **27 Dec 2026:** gaps B1 to B4 fixed, all suites run again, image built from this code.
- **27 Dec 2026:** gap B8 fixed. Unit, API, integration and acceptance tests passed again, and the 29 files of DEV were untouched.
