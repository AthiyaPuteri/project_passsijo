# Release record

This is the form from section 13 of the guides, filled in for the localhost integration. **It is not an approved release.** Fill in a new one for every release.

| Field | Record |
| --- | --- |
| Release, target, date, owner | Localhost integration, one Windows 11 computer, 27 December 2026. Owner: to be named |
| Commits | `480a15af` (branch `feature/localhost-integration`, on top of `0c102f67`), merged into `main` as `870c0fba` with the same files ([PR 62](https://github.com/wolfdroid/project_passsijo/pull/62)). The builds below are newer: `3b95830d` plus the changes of the second round, made before these were committed |
| Automatic checks | Passed on GitHub for the branch and for `main`, with the 148 Oracle tests. The check of the database files was skipped, because no database file changed |
| API description | Version 0.11.0, 144 operations. SHA-256 of the file in Git: `7c6f2ef0a06dce5ebd27775b2b5945f0c01d5a5e1f23f5d8dbe8080a0b908ec1`. A copy on Windows gives `ec5cb865fd1af91b77c72a88bb637e05cf71a9c10bf402c39ffcab3ca26af6ec`, only because its lines end differently |
| App versions | Backend 0.11.0, web 0.1.0, mobile 1.0.0 (version code 1) |
| Image | `bions-backend:local`, `sha256:7e997802d25f54b5a49c7575b25db1339f2ed29c7fc9c26f36f617b956405c94`, only on this computer. Its 188 `src` files are equal to the project folder |
| Gateway | `caddy:2` (2.11.9), `sha256:05d7be1eb161002c57802c6e55758fb833decec4de0ad085a91306d42c7dba41` |
| Web build | `build:gateway`, 2.6 MB. SHA-256 over the sorted list of file checksums: `180fc70d3b38a6b31fd9b0df814dfca818c5db92f22708b2a2dc0941d515c801` |
| Phone build | None. Expo Go only |
| Oracle | Free 23.26.4.0, schema `PASSSIJO_DEV`, 119 tables, no schema change. Restore: practised on 27 December 2026, see the [runbook](../runbooks/backup-restore.md) |
| Gateway name, TLS, cookies | `https://localhost`, own certificate, checked by `test:acceptance` |
| Secrets replaced | Yes, all four on 27 December 2026. Reviewer: to be named. See [05](05-gateway-and-security.md#replace-the-leaked-secrets) |
| Worker | Healthy; data check passed; sent its messages after a stop and a kill |
| S01 to S16 | [06-acceptance.md](06-acceptance.md) |
| Rollback | Practised with the backend of `0c102f67` ([runbook](../runbooks/backup-restore.md#4-go-back-to-the-earlier-version-of-the-backend)). Operator and contact: to be named |
| Decision and reviewer | **Hold until reviewed** |

The checksums of the image and the web build are of this computer's files and change with every build.

## Open risks

| Risk | Owner | Deadline |
| --- | --- | --- |
| Balances in the app switcher | To be named | First APK |
| No approved terms text | To be named | Before new customers use the web |
| The backup is made by hand, is not encrypted and is on the same disk | To be named | Before real data |
| No fill seen during market hours | To be named | Next trading day |
| The learning assistant sends questions to Google Gemini; the free tier uses them to improve products ([decision 0010](../decisions/0010-retention-privacy-open.md)) | To be named | Before real customers |
| Known warnings in packages (backend tools 37, mobile 7) | To be named | Next SDK update |

## What a platform adds

These parts wait for the choice of a platform ([decision 0009](../decisions/0009-production-topology-open.md)). The AWS version of the guide adds its own checks AWS01 to AWS10.

1. A place for the API and the worker that can reach Oracle over a private network. Files need a disk or store that survives a restart.
2. A real name and certificate. The web and the API must share one address, because of the cookies.
3. Separate secrets for that environment, in a secret store.
4. An image registry, and builds made by GitHub from one commit.
5. Real e-mail for the sign-in codes.
6. Automatic, encrypted backups in another place, monitoring and an alarm. Practise the restore and the way back there again.
7. An APK that points to the `https://` address.
