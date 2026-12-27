# Release record

This is the form from section 13 of the guides, filled in for the localhost integration. **It is not an approved release.** Fill in a new one for every release.

| Field | Record |
| --- | --- |
| Release, target, date, owner | Localhost integration, one Windows 11 computer, 27 December 2026. Owner: to be named |
| Commits | Branch `feature/localhost-integration`, on top of `0c102f67`. The builds below were made just before these commits |
| API description | Version 0.11.0, 144 operations. SHA-256 `ec5cb865fd1af91b77c72a88bb637e05cf71a9c10bf402c39ffcab3ca26af6ec` |
| App versions | Backend 0.11.0, web 0.1.0, mobile 1.0.0 (version code 1) |
| Image | `bions-backend:local`, `sha256:376c9cf747a272502bba642174232701e817fcdb6a518e3a036069a49d01c1f0`, only on this computer |
| Gateway | `caddy:2` (2.11.9), `sha256:05d7be1eb161002c57802c6e55758fb833decec4de0ad085a91306d42c7dba41` |
| Web build | `build:gateway`, 2.6 MB. SHA-256 over the list of file checksums: `760632b9546c82acf7cfd81020b005a635a68a2e93b0b8fbc7ff3ba3ef51ebcd` |
| Phone build | None. Expo Go only |
| Oracle | Free 23.26.4.0, schema `PASSSIJO_DEV`, 119 tables, no schema change. Restore: not tried |
| Gateway name, TLS, cookies | `https://localhost`, own certificate, checked by `test:acceptance` |
| Secrets replaced | Yes, all four on 27 December 2026. Reviewer: to be named. See [05](05-gateway-and-security.md#replace-the-leaked-secrets) |
| Worker | Healthy; data check passed; sent its messages after a stop and a kill |
| S01 to S16 | [06-acceptance.md](06-acceptance.md) |
| Rollback | None yet |
| Decision and reviewer | **Hold until reviewed** |

The checksums are of this computer's files and change with every commit and build.

## Open risks

| Risk | Owner | Deadline |
| --- | --- | --- |
| Balances in the app switcher | To be named | First APK |
| No approved terms text | To be named | Before new customers use the web |
| No backup or restore practice | To be named | Before real data |
| No fill seen during market hours | To be named | Next trading day |
| Known warnings in packages (backend tools 37, mobile 7) | To be named | Next SDK update |

## What a platform adds

These parts wait for the choice of a platform ([decision 0009](../decisions/0009-production-topology-open.md)). The AWS version of the guide adds its own checks AWS01 to AWS10.

1. A place for the API and the worker that can reach Oracle over a private network. Files need a disk or store that survives a restart.
2. A real name and certificate. The web and the API must share one address, because of the cookies.
3. Separate secrets for that environment, in a secret store.
4. An image registry, and builds made by GitHub from one commit.
5. Real e-mail for the sign-in codes.
6. Backups, monitoring and an alarm, and a practised way back.
7. An APK that points to the `https://` address.
