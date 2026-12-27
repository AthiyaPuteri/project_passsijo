# Step 1: database

**State: done on localhost.** The database needed no change for the integration.

- Oracle runs in the container `oracle-alp`, service `FREEPDB1`. The app uses the schema `PASSSIJO_DEV`; the tests use `PASSSIJO_TEST` and never touch DEV.
- The schema comes from the generator in `database_template/`, not from a migration tool ([decision 0001](../decisions/0001-schema-generator-not-flyway.md)). The API and the worker compare every table and column when they start, and refuse to start when something is different.

## Checks on 27 December 2026

| Check | Command (in `backend`) | Result |
| --- | --- | --- |
| Schema equals the definition | `npm run db:check` | PASS: 119 tables |
| Money, holds and ledger add up | `npm run check:data` | PASS: no problems, also after all test orders of this day |
| Real Oracle tests | `npm run test:integration` | PASS: 148 of 148 |

## Rules for the integration

- Only the API and the worker connect to Oracle. The port is open for this computer only; check with `docker port oracle-alp`.
- `npm run db:build -- --yes` deletes all data in DEV. Run `npm run seed:dev` after it.
- The integration left test customers with names that start with `uji.` in DEV. They do no harm; a rebuild removes them.

## Open

| What | When |
| --- | --- |
| Backup, and a restore of database and private files into an empty place (S16) | Can be practised on localhost; must be done before real data |
| Changing tables without losing data | Before the first server with data ([decision 0009](../decisions/0009-production-topology-open.md)) |

## Log

- **27 Dec 2026:** schema, data and integration tests checked before and after the changes.
- **27 Dec 2026:** the password of `PASSSIJO_DEV` replaced. Schema and data checks pass with the new one.
- **27 Dec 2026:** the Oracle container made again on the same data, reachable from this computer only, with a new admin password. All schemas are still there, and the schema, data, contract and acceptance checks pass.
