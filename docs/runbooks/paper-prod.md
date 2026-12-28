# Runbook: a new PAPER_PROD database

**It may not start now.** The steps were practised once, on 28 December 2026, in an empty throw-away database on one computer: `test:acceptance` passed 8 of 8. They never ran on a real server. Where PAPER_PROD runs is still an open decision ([0009](../decisions/0009-production-topology-open.md)). This page says what must exist first, and how the database is filled once, without demo users. PAPER_PROD is for real people with virtual money.

The set-up of the [AWS TEST server](aws-server.md) is **not** for PAPER_PROD: Oracle Free gets no security patches, and `setup-database.sh` always loads the demo users.

## 1. What must exist first

One wrong setting must never be enough to delete this database or fill it with test data. The scripts look only at `BIONS_ENV` and `NODE_ENV`, so the walls must stand outside them:

| Must exist | Why |
| --- | --- |
| A database of its own, on a supported Oracle version, with TLS and its own backups | A test, a seed or a rebuild elsewhere cannot reach it |
| **No route** to it from developer computers, from CI or from TEST | A wrong `.env` file then finds nothing |
| Two users: an owner of the tables, and an app user **without table rights** | The API and the worker can never drop a table. The rights are in [`setup-database.sh`](../../infra/aws/setup-database.sh), steps 1 and 2, also for the audit records: read and add only |
| The password of the owner known to one or two people, and in no server setting | Only section 2 needs it |
| Its own secrets, signing key, AWS roles, file store and mail service | A leak in TEST opens nothing here |
| `BIONS_ENV=PAPER_PROD` with `NODE_ENV=production`, without `PUSH_ENABLED` | The API and the worker refuse to start otherwise |
| Decisions on privacy, on keeping data, and on the terms text | [0010](../decisions/0010-retention-privacy-open.md) |

## 2. Build the tables, once

`00-run-reference.sql` makes the tables and only the reference data: roles, calendar, stocks, rules and catalogue. No users, orders or posts.

- **It first deletes every `BNS_` table that is there.** Run it once, on an empty schema, and never again.
- **Never `00-run-all.sql`.** That adds the demo users, and made-up incidents that are stored as PAPER_PROD, so staff would see an open incident that never happened.

As the owner of the tables, from the folder `database_template/db`, on a machine that may reach the database. `sqlplus` asks for the password, so it is in no file and no command:

```bash
export NLS_LANG=AMERICAN_AMERICA.AL32UTF8
sqlplus <owner>@<host>:<port>/<service>
```

```sql
SELECT COUNT(*) FROM user_tables WHERE table_name LIKE 'BNS\_%' ESCAPE '\';
```

This must be **0**. If not, stop here. Then:

```sql
WHENEVER SQLERROR EXIT FAILURE
@00-run-reference.sql
SELECT object_name, object_type FROM user_objects WHERE status <> 'VALID';
SELECT trigger_name FROM user_triggers WHERE status <> 'ENABLED';
```

The last two must find nothing: the ledger rules are triggers, and SQL*Plus calls a broken one only a warning. Then give the app user its rights, as in `setup-database.sh`.

## 3. Check, as the app user

With the settings of PAPER_PROD, on its server. The image has no scripts, so give it those of the same commit. `<settings>` is the file with the secrets, readable only for root:

```bash
docker run --rm --env-file <settings> -v <project>/backend/scripts:/app/scripts:ro <image with digest> scripts/db-check.js
docker run --rm --env-file <settings> -v <project>/backend/scripts:/app/scripts:ro <image with digest> scripts/check-data.js
```

Both must pass. The first line of each names the user, which must be the app user; the second also names `PAPER_PROD`.

## 4. The first ADMIN

No route in the API can give a staff role, so the first ADMIN is made on the server. In production the script asks for the ticket or decision that allows this person, and writes it in the audit record:

```bash
docker run --rm -it --env-file <settings> -v <project>/backend/scripts:/app/scripts:ro <image with digest> \
  scripts/staff-create.js --username <name> --email <a real address> --role ADMIN \
  --reason "First ADMIN of PAPER_PROD, made by <your name>" --approval "<ticket or decision>" --expires <YYYY-MM-DD>
```

It asks for the password twice and shows it nowhere. `--expires` is the last day the role works; make a new ADMIN user before that day, because the script never changes an existing one. Make a second person ADMIN from the start, so that one lost password does not lock everybody out.

## 5. Before the first customer

1. Start the API and the worker. Sign in as the ADMIN: this proves that real e-mail arrives.
2. Read and approve the terms: Kontrol Simulasi → "Ketentuan dan privasi" → "Setujui teks ini". Before that, no new customer can open an account.
3. The price history is empty, because `seed:market` refuses PAPER_PROD. Decide what the charts should show.
4. Practise a restore, and write down how long it took ([backup-restore.md](backup-restore.md)).
