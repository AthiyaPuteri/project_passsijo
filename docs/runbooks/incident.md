# Runbook: an incident

For the people on call (TRADING_OPS, AI_OPS, SECURITY_OPS or ADMIN). It follows developer guide 20.2.
All calls below are on the API with a staff token; every change is in the audit log with the
request's `X-Request-Id`. The staff console has the same under Insiden and Kontrol Simulasi.

**Not every trouble starts at section 1.** Go straight to section 7 when someone sees private data of another person,
to section 8 when a password or key leaked, and to section 9 when a file is damaged. Record the incident afterwards.

## 1. Open the incident

Write what you see, not a guess about the cause. No customer data in the text.

```http
POST /api/v1/staff/ops/incidents
{ "severity": "SEV2", "summary": "TEST: quote feed stale since 02:12 UTC", "serviceCode": "MARKET_DATA" }
```

Put the environment (DEV, TEST, PAPER_PROD) and the time in UTC in the summary.

The answer has `incidentId` and `incidentNumber` (for chat and the write-up).

| Severity | Use for |
| --- | --- |
| SEV1 | Money or positions may be wrong for many users, or the API is down |
| SEV2 | One service is broken for many users (orders, quotes, transfers) |
| SEV3 | One service is slow or partly broken; a workaround exists |
| SEV4 | Small or cosmetic; no user is blocked |

Record that someone is on it: `POST /api/v1/staff/ops/incidents/{id}/events` with
`{ "eventType": "ACKNOWLEDGED", "detail": "..." }`. Write in the detail **which version was running**: on the AWS
server the digest in `BIONS_IMAGE` (`/etc/bions/release.env`), on localhost the commit (`git rev-parse HEAD`).

## 2. Pause the smallest thing

Switch off only the service that is affected, and name the incident:

```http
PUT /api/v1/staff/ops/service-controls/MARKET_DATA
{ "action": "DISABLE", "reason": "Stale quotes, see INC-...", "incidentId": 1012 }
```

- `ORDER_SUBMISSION` stops **new** orders only. Cancels, matching, settlement and reconciliation go on.
- **Orders are filled wrongly?** Switch off `MARKET_DATA` too. No new prices come, and after about 15 seconds the worker
  finds no fresh price and fills nothing. Do not stop the whole worker: that also stops settlement, expiry and e-mail.
- The switches stop **writing** only. No switch stops reading; for that see section 7.
- A switch can end by itself: add `expiresAt` to a DISABLE.
- The incident shows every switch made for it (`GET /api/v1/staff/ops/incidents/{id}`).

Then record `MITIGATION_STARTED`, and `MITIGATED` once the harm has stopped.

## 3. Keep the evidence

- `GET /api/v1/staff/ops/status`: the backlogs (outbox, settlements, UNKNOWN orders, documents, e-mail, scans).
- `GET /api/v1/staff/ops/outbox/dead`: failed events. Do not delete them.
- Logs: search by `requestId`, order id, run id or outbox event id.
- **Save the logs before you restart or change the version.** New containers start with empty logs. On localhost:
  `docker compose -f infra/compose.yml logs --no-color api worker > <private file>`. On the AWS server: "Save the logs"
  in [aws-server.md](aws-server.md#5-daily-use).
- Never edit a posted journal, and never delete a failed event to make a number look right.

## 4. Decide what really happened

For each affected order, transfer or event: did it commit, roll back, or is it still unknown?
UNKNOWN orders are resolved by the reconcile job from the fill records; do not set them by hand.
Check the unique keys and the ledger before you replay anything.

## 5. Correct

Only through an approved path: a reversal journal, a replay of a DEAD outbox event
(`POST /api/v1/staff/ops/outbox/{id}/replay`), or a reviewed migration. A financial change needs a second person.

## 6. Recover and close

1. Run the data check: `npm --prefix backend run check:data` on localhost, `docker compose run --rm setup scripts/check-data.js`
   on the AWS server ([settings loaded first](aws-server.md#5-daily-use)). The worker also does it at every start
   (`data_check_passed` in its log). Then the smoke checks.
2. Switch the service back on with the incident id: `{ "action": "ENABLE", "reason": "...", "incidentId": 1012 }`.
3. Watch `/api/v1/staff/ops/status` for a while.
4. Record `RECOVERED`, then `CLOSED`. A CLOSED incident takes no more steps or switches, so write first:
   - the root cause, and what will stop it happening again;
   - who was affected, how, and how long it took to recover;
   - the work that remains, each with **an owner and a date**.

## 7. Someone sees private data of another person

The most serious case. Act first, understand later.

1. **Close reading at once.** No switch does this, so stop the API: `docker compose -f infra/compose.yml stop api` on
   localhost, `docker compose stop nginx api` on the AWS server. The worker may go on.
2. **Save** the logs, the time in UTC, both user ids, the address that was opened, and the version of the server and of
   the web or phone app. No pictures with names or amounts in the incident.
3. **Tell the privacy owner** the same day ([decision 0010](../decisions/0010-retention-privacy-open.md); the name is still
   to be filled in). That person decides whether the people concerned must be told.
4. **Find out** whether the server, a cache in between (CloudFront, the gateway) or the app itself kept the data.
5. **Before you open again,** repeat S04, S05 and S13 of [06-acceptance.md](../integration/06-acceptance.md), and on AWS also
   AWS05: two people open the same private address and each sees only their own data.
6. End all sessions if a token or cookie of someone else was given out: the SQL is under "End all sessions" in
   [backup-restore.md](backup-restore.md) and [aws-server.md](aws-server.md#restore).

## 8. A password or key leaked

It is leaked when it was in a commit, a log, a picture or a message, even for a minute. Deleting it there does not help.

1. **Replace it.** On localhost: [05-gateway-and-security.md](../integration/05-gateway-and-security.md#replace-the-leaked-secrets).
   On the AWS server: [Replace a password or key](aws-server.md#replace-a-password-or-key).
2. **Restart** the API and the worker, so they stop using the old one.
3. **End all sessions** if it was the signing key, a password of a user, or anything that opens the database (SQL: see
   section 7, step 6).
4. **Prove that the old one is dead.** An old database password gives `ORA-01017`, a token signed with the old key gives
   `401`, an old user password gives `401`.
5. **Look where else it was used:** the other environments, the GitHub settings, other computers.
6. **Look what was done with it:** Log Audit in the staff console, the logs of the API, and on AWS CloudTrail (who read the
   secret, who signed in).
7. **Tell the privacy owner** if it opened personal data. Then find out how it got out.

**A customer or staff user says that their password is known to someone else:** end their sessions
(`POST /api/v1/staff/users/{id}/sessions/revoke`) and let them change it. If they cannot sign in any more, suspend the
account (`PUT /api/v1/staff/users/{id}/status`).

## 9. A file is damaged

A customer gets an error for a document, and the log of the API says `document_file_damaged` (a statement or
confirmation) or `stored_file_damaged` (research or a picture in a post). The server refuses such a file by itself.
`document_file_missing` and `stored_file_missing` mean that it is gone.

1. **Take it out of sight:** withdraw the version under Penerbitan Riset, or hide the post under Moderasi Komunitas.
2. **Do not make a new file by hand.** Find out whether it is one file or the whole disk.
3. **Put the file back** from the backup, in the same place. The database knows the right checksum:

   ```sql
   SELECT storage_key, sha256 FROM bns_generated_document WHERE generated_document_id = :id;
   SELECT storage_key, sha256 FROM bns_stored_file WHERE stored_file_id = :id;
   ```

   `sha256sum <file>` must give the same value. The place is `backend/var/files/` on localhost and
   `/srv/bions-test/private-files/` on the AWS server, plus the `storage_key`.
4. **Check:** download it as its owner, and check that another customer gets 404 (S12). Then publish again.

## Restore, and what is still open

The way back is written down and was practised on localhost: [backup-restore.md](backup-restore.md). For the AWS server see
[aws-server.md](aws-server.md#6-backup-and-restore); it was never tried there. Still open project decisions (guide 20.2):
how much data may be lost, how long a restore may take, and how long backups are kept (`docs/decisions/README.md`).
