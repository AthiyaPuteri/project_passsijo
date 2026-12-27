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
| Backup restored into an empty place, with the private files | See the [runbook](../runbooks/backup-restore.md) | PASS: schema, data, all 11 stored files, and a download by the owner |

## Rules for the integration

- Only the API and the worker connect to Oracle. The port is open for this computer only; check with `docker port oracle-alp`.
- `npm run db:build -- --yes` deletes all data in DEV. Run `npm run seed:dev` after it.
- `npm run seed:market` fills the price history. Run it after a rebuild; without it the charts are almost empty.
- `npm run seed:history` then adds two years of made-up customers, orders, posts and support cases. Make a backup and stop the worker first; see the commands in [`backend/README.md`](../../backend/README.md).
- The integration left test customers with names that start with `uji.` in DEV. They do no harm; a rebuild removes them.

## Open

| What | When |
| --- | --- |
| Automatic backups, encrypted and outside this computer | With the platform; must be there before real data |
| Changing tables without losing data | Before the first server with data ([decision 0009](../decisions/0009-production-topology-open.md)) |

## Log

- **27 Dec 2026:** schema, data and integration tests checked before and after the changes.
- **27 Dec 2026:** the password of `PASSSIJO_DEV` replaced. Schema and data checks pass with the new one.
- **27 Dec 2026:** the Oracle container made again on the same data, reachable from this computer only, with a new admin password. All schemas are still there, and the schema, data, contract and acceptance checks pass.
- **27 Dec 2026:** backup made and restored into an empty copy. The first try, with Oracle's export, failed: the `lite` image has no XML library. The check was also run on a copy with one file deleted and one changed, and it failed as it should.
- **27 Dec 2026:** price history filled; the data check still passes.
