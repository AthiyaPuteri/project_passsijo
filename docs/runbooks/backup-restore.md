# Runbook: backup, restore and going back a version

For localhost. The AWS server has its own steps in [aws-server.md](aws-server.md#6-backup-and-restore). All commands are for PowerShell, from the project folder. Practised on 27 December 2026; the results are in [06-acceptance.md](../integration/06-acceptance.md) (S16). The two copy commands were made safer on 28 December: the shell in them was tried with small folders, not yet with the real database.

The database and the private files belong together: the database only stores the name and checksum of a file. Always back up and restore **both, from the same moment**. That is why everything stops for a short time.

## 1. Make a backup

It took 15 seconds and 10.2 GB. The new backup replaces the last one, but only after it is complete, so for a moment you need 10 GB more. Stop `npm run dev` and `worker:dev` too, if they run.

```powershell
docker compose -f infra/compose.yml stop api worker
```

```powershell
docker stop -t 120 oracle-alp
```

```powershell
docker run --rm --network none -v oracle-alp-data:/from/database:ro -v "${PWD}/backend/var/files:/from/files:ro" -v bions-backup:/backup caddy:2 sh -c "rm -rf /backup/new && mkdir -p /backup/new && cp -a /from/. /backup/new/ && rm -rf /backup/database /backup/files && mv /backup/new/database /backup/new/files /backup/ && rmdir /backup/new"
```

```powershell
docker start oracle-alp
```

Wait until `docker ps` says `(healthy)`, then:

```powershell
docker compose -f infra/compose.yml up -d
```

**What to know about this backup**

- It is on the same disk. It helps against a mistake, not against a broken disk or a stolen computer.
- It is not encrypted, and it holds everything in the Oracle volume: also the other schemas and all password hashes. Do not share it.
- `backend/.env` is not in it. Without the same passwords and keys, a restored database cannot be used.
- Oracle's own export (Data Pump) does not work in this image: the `lite` version has no `expdp` and no XML library.

## 2. Check that the backup can be restored

A backup that was never restored is only a hope. This copies it into an empty database and folder, next to the real ones, and checks the copy. Nothing in it can reach the real database, a mailbox or the internet. It took 17 seconds.

```powershell
docker compose -f infra/restore-check.yml run --rm check
```

Expected at the end: `Restore check passed.` It looks at the schema, the money and ledger rules, and the checksum of every stored file. It also signs in as `sim.budi` to download a document, and checks that `sim.rina` cannot get it. The `info` line says how old the newest record is: everything after that moment would be lost.

Throw the copy away (another 10 GB), also before you check a newer backup:

```powershell
docker compose -f infra/restore-check.yml down --volumes
```

## 3. Restore after a real loss

**This deletes the current database and files.** Run section 2 first, so you know the backup is good. The copying and the SQL were practised in the separate copy, never on the real volume.

1. **Stop everything**, as in section 1 (the first two commands).
2. **Put the backup back:**

   ```powershell
   docker run --rm --network none -v bions-backup:/backup:ro -v oracle-alp-data:/to/database -v "${PWD}/backend/var/files:/to/files" caddy:2 sh -c "test -d /backup/database/FREE && test -d /backup/files && rm -rf /to/database/* /to/files/* && cp -a /backup/database /backup/files /to/"
   ```

   It first checks that there is a backup. If it ends with an error at once, nothing was deleted: look for the backup with `docker volume ls`.

3. **Start only the database:** `docker start oracle-alp`, and wait for `(healthy)`.
4. **End all sessions.** The backup brings back sessions that people have closed since then.

   ```powershell
   @'
   ALTER SESSION SET CONTAINER = FREEPDB1;
   ALTER SESSION SET CURRENT_SCHEMA = passsijo_dev;
   UPDATE bns_refresh_token SET status = 'REVOKED', revoked_at = SYS_EXTRACT_UTC(SYSTIMESTAMP) WHERE status = 'ACTIVE';
   UPDATE bns_auth_session SET status = 'REVOKED', revoked_at = SYS_EXTRACT_UTC(SYSTIMESTAMP), revoke_reason = 'ADMIN_REVOKED' WHERE status = 'ACTIVE';
   COMMIT;
   EXIT
   '@ | docker exec -i oracle-alp sqlplus -s / as sysdba
   ```

   End the refresh tokens too: with only the sessions ended, the data check reports a problem for each one.
5. **Check:** `npm --prefix backend run db:check` and `npm --prefix backend run check:data`.
6. **Start the API, and the worker last:** `docker compose -f infra/compose.yml up -d api web`, look at the app, then the same with `worker`. The worker sends every message that was still waiting at the moment of the backup. Messages that were already sent are not sent again.

Passwords changed after the backup are back to the old ones, also those of the database users. If a password was changed because it leaked, change it again.

## 4. Go back to the earlier version of the backend

This works only when both versions use the **same database definition**. If a file in `database_template/` changed between them, the older backend refuses to start.

Before you build a new version, keep the image that works:

```powershell
docker tag bions-backend:local bions-backend:previous
```

To go back:

```powershell
docker tag bions-backend:previous bions-backend:local
```

```powershell
docker compose -f infra/compose.yml up -d --no-build --wait api worker
```

Practised with the backend from before the integration (`0c102f67`) under the newer web app. It was healthy after 7 seconds, people stayed signed in, an order made on the newer version was still there, and sending it again made no second order. The web app itself was not rolled back; for that, build it again from the older commit.

## On a platform

Use the platform's own snapshots of the database and the file store, kept outside the server and encrypted. The rules stay the same: database and files from the same moment, practise the restore, end all sessions, worker last.
