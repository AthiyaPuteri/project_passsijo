# Step 5: one HTTPS address, and security

**State: done on localhost.** All leaked secrets are replaced.

## The gateway

`infra/compose.yml` starts the API, the worker and a Caddy gateway. The gateway shows how it will work on a server: people see one HTTPS address, and everything else stays inside.

| Address | What happens |
| --- | --- |
| `/api/…` | Passed to the API. Errors stay JSON, never a web page |
| `/assets/…` | Files of the web build, kept by the browser for a year. On AWS only `index-*.js` and `index-*.css` are, because the pictures keep their names. A missing file is a 404 and is not kept |
| `/health`, `/docs`, `/metrics` | 404: only for use inside |
| Everything else | The web app, with the security headers of `frontend/vercel.json` |

The API runs in production mode here: cookies only over HTTPS, no Swagger page, and one trusted proxy in front.

**HSTS is 0 on localhost on purpose.** With a real value the browser would force HTTPS on every other project you run on `localhost`. On a server, set `HSTS_SECONDS` once HTTPS works, and `SITE_ADDRESS` to the real name; Caddy then gets a certificate by itself. Any other gateway (Nginx, CloudFront) is fine if it follows the same table.

## Security controls from the guides

| Control | How it is done here | Checked by |
| --- | --- | --- |
| HTTPS, one address | Caddy on `127.0.0.1:443` | `test:acceptance -- https://localhost` |
| Strict input | Zod on every route; unknown fields are refused | API tests |
| Only your own data | Owner check in every query; someone else's id answers 404 | Integration tests; acceptance S05 |
| SQL injection | Values are always bound, never pasted into SQL | Backend rules and tests |
| Abuse | Limits on sign-in, posts, uploads and the assistant, and per user on everything else | API tests; live: request 121 in a minute was refused |
| Web sessions | Access token in memory; refresh token in a cookie that scripts cannot read, only for the sign-in routes and only over HTTPS | Acceptance S02; looked at in the browser |
| Shared computers | After signing out, Back never shows a private page | Real Chrome; `restartRestoredPage.test.js` |
| Phone sessions | Refresh token and device key in the phone's secure storage; access token in memory | Mobile tests |
| New devices and staff | A code by e-mail | Acceptance S03; integration tests |
| Script injection | Content Security Policy that allows only our own files | 12 pages opened, nothing blocked |
| Files | Private until ClamAV says clean; only for the owner | Integration test FILE-01; live |
| Logs | No passwords, tokens, codes, e-mail addresses or receipt keys. The API logs the pattern of an address, not the address itself | 456 log lines searched for 15 private values: none. Receipt key: see S13 in [06](06-acceptance.md) |
| Secrets in the apps | None in the web build or the phone bundle | Both searched |
| Learning assistant | Reads no user or account data and cannot place orders. The chat is not stored or logged. 20 questions a day per user | API tests: `education.test.js` |

### What the learning assistant sends out

Each question goes to the Gemini API of Google, on the internet, with up to three earlier questions and answers of the same chat and the lessons. A second request sends the reply back to be checked. No user id or account data goes along, but people can type private things themselves.

On Google's free tier the content is used to improve Google's products, so real customers need the paid tier. The decision and what is still open are in [0010](../decisions/0010-retention-privacy-open.md).

## Replace the leaked secrets

These values were once committed to this public repository. Deleting them from the files does not help, because old commits stay readable. Only new values help.

| Secret | State | Proof |
| --- | --- | --- |
| `DB_PASSWORD` (schema `PASSSIJO_DEV`) | Replaced on 27 Dec 2026 | The old one is refused (`ORA-01017`) |
| `JWT_SECRET_HEX` | Replaced on 27 Dec 2026 | A token signed with the old key gets `401` |
| `DEV_DEMO_PASSWORD` | Replaced on 27 Dec 2026, and 21 open demo sessions ended | Signing in with the old one gets `401` |
| Oracle admin password (`sys`, `system`, `pdbadmin`) | Replaced on 27 Dec 2026 | The old one is refused for all three (`ORA-01017`) |
| `backend/.env.test` | Not needed | Its values are in no commit |

All current values in `backend/.env` and `backend/.env.test` were searched for in every Git object: none is there.

**To do it on another computer** that still has the old values:

1. **Stop** the API and the worker.
2. **Database password.** Run this with a new password, then put it in `DB_PASSWORD` in `backend/.env` and in your SQL editor.

   ```powershell
   @'
   ALTER SESSION SET CONTAINER = FREEPDB1;
   ALTER USER passsijo_dev IDENTIFIED BY "<NEW_PASSWORD>";
   EXIT;
   '@ | docker exec -i oracle-alp sqlplus -s / as sysdba
   ```

3. **Oracle admin password.** The same way, with a new password for these three users.

   ```powershell
   @'
   ALTER USER sys IDENTIFIED BY "<NEW_ADMIN_PASSWORD>" CONTAINER=ALL;
   ALTER USER system IDENTIFIED BY "<NEW_ADMIN_PASSWORD>" CONTAINER=ALL;
   ALTER SESSION SET CONTAINER = FREEPDB1;
   ALTER USER pdbadmin IDENTIFIED BY "<NEW_ADMIN_PASSWORD>";
   EXIT;
   '@ | docker exec -i oracle-alp sqlplus -s / as sysdba
   ```

4. **Signing key.** Make a new one and put it in `JWT_SECRET_HEX`. Do not keep the old one in `JWT_PREVIOUS_SECRET_HEX`: a leaked key must stop working at once.

   ```powershell
   node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

5. **Demo password.** Put a new one of at least 15 characters in `DEV_DEMO_PASSWORD`, then run `npm --prefix backend run seed:dev`. This does not end sessions that are already open: end those too, per user in the staff console, or rebuild the database.
6. **Check:** `npm --prefix backend run db:check` passes, and signing in with the old demo password fails.

## Close the database port

The setup command in the [root README](../../README.md) opens port 1521 for this computer only (`-p 127.0.0.1:1521:1521`). An older container may open it for everyone on the same network. Check with:

```powershell
docker port oracle-alp
```

It must say `127.0.0.1:1521`. If it says `0.0.0.0:1521`, remove the container and make it again as in step 2 of the root README. The data stays in the volume `oracle-alp-data`, and the passwords stay as they were. Leave `-e ORACLE_PWD=…` out when the volume already holds a database: it is only used the first time.

**State: done on this computer on 27 December 2026.** The port no longer answers on the network address, and the API container still reaches the database.

## The API's own address

Set `HOST=127.0.0.1` in `backend/.env`. With `0.0.0.0`, everyone on the same Wi-Fi can reach the API; use that only while you test with a phone. This counts for `npm run dev`; the gateway setup ignores it and opens the API for this computer only.

**State: done on this computer on 27 December 2026.** To test with a real phone, set it to `0.0.0.0` again for that time only.

## Open

| What | When |
| --- | --- |
| A limit per address on sign-in and refresh at the gateway, and shared counters for more than one API process | With the platform |
| Staff sign-in that cannot be phished (passkeys) | Before real staff use it |
| How long data and logs are kept ([decision 0010](../decisions/0010-retention-privacy-open.md)) | Before real users |

## Log

- **27 Dec 2026:** gateway added and checked; security controls compared with section 4 of the guides.
- **27 Dec 2026:** three leaked secrets replaced and the old ones tested. Found that the Oracle admin password leaked too, and that port 1521 was open to the network.
- **27 Dec 2026:** both fixed: admin password replaced, container made again for this computer only. The whole chain passed again: 9 of 9 acceptance checks over HTTPS.
- **27 Dec 2026:** the learning assistant added to this page. Receipt keys looked for in the logs of the API and the gateway: none.
- **27 Dec 2026:** `HOST` set to `127.0.0.1` on this computer. The web address checked in real Chrome.
