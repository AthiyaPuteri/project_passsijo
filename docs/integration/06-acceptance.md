# Acceptance checks: S01 to S16, AWS01 to AWS10, F01 to F08

The 34 checks of the guides. Results of **27 and 28 December 2026** on one Windows computer.

- **Build:** `494bfeef` plus the changes of 28 December, not committed yet. **Owner and reviewer of every line: to be named.** So no line here counts as an approved result.
- "Production run" means the server, web build and release APK of [09-four-guides-check.md](09-four-guides-check.md).

- `PASS`: seen working. `FAIL`: seen not working. `BLOCKED`: cannot run until something else is done. `NOT RUN`: not tried.
- A skipped check is never a pass. A check with several parts has one line per part.
- "Automatic" means a test that anyone can run again. "Live" means tried by hand or with a script on the running system.

| Check | Part | Result | Evidence |
| --- | --- | --- | --- |
| **S01** Release | No secret, mock API or lab fallback in the apps | PASS | Live: web build and phone bundle searched for 9 private values |
| | The image has the code of the commit | PASS | Live: all 188 files of `backend/src` in the image are equal to `480a15af` |
| | The phone package holds no Firebase, no key and no test address | PASS | Live, 28 December: the release APK searched |
| | Web build and phone build are from the same commit | NOT RUN | Both were made from the same files on 28 December, before the commit |
| **S02** Web address | Deep link, missing file, unknown API address, headers, cookies, caching | PASS | Automatic: `test:acceptance -- https://localhost` |
| | The same in a real browser over HTTPS | PASS | Live in Chrome, with a temporary profile that trusts only this certificate: see [03-web.md](03-web.md#other-checks-on-27-december-2026) |
| **S03** Sign-in | New device, wrong code, right code, strange origin | PASS | Automatic: `test:acceptance`. Live on web and phone in the production run |
| | Expired code | PASS | Automatic: `backend/test/api/devices.test.js` |
| **S04** Sessions | Two tabs, and signing out in one of them | PASS | Live in the browser; `refreshCrossTab.test.js` |
| | Signing out during a refresh | PASS | Automatic: `mobile/bions-mobile/tests/logout.test.mjs`, web sign-out tests |
| | Phone removed from the web, then started again | PASS | Live on the emulator; automatic in `test:acceptance` |
| | A new password ends all other sessions | PASS | Live in the production run; `auth.test.js`, `oracle.test.js` |
| **S05** Access | A second customer and staff roles | PASS | Automatic: integration tests and `test:acceptance` |
| **S06** One order | Bought on the phone, the same order in the browser | PASS | Live, also with the APK, and automatic in `test:acceptance` |
| **S07** Double confirm | Two quick clicks make one order | PASS | Live in the browser; `orderSend.integration.test.jsx` |
| | Same key again, and the same key with a changed order | PASS | Automatic: `recovery.test.js`, `trading.test.js` |
| **S08** Lost reply | The order is found again, and there is no second one | PASS | Live on web and phone, also with the APK and a line that stayed dead; automatic in `test:acceptance` |
| | The same for a top-up (web) and a withdrawal (phone) | PASS | Live in the production run: the money moved once |
| | The receipt is not there yet, and comes later | PASS | Automatic, with a simulated server: `orderRecoveryApi.test.js` (web), `submit.test.mjs` (phone) |
| **S09** Uncertain save | Oracle saved it, and Oracle did not save it | PASS | Automatic: `recovery.test.js` |
| **S10** Trading | Partly filled, rest cancelled, settled once | PASS | Automatic, with a test clock: `worker.test.js`. The test uses other numbers than the guide's 400 of 1,000 |
| | A fill during real market hours, seen in both apps | PASS | Live, Monday 28 December, 09:05 WIB, on localhost: 500 of 500 shares after 0.6 seconds, the same order for a browser and a phone client. In the production run (with an earlier opening) also on the screens: bought on the phone, sold on the web |
| **S11** Worker | Stopped, killed and started again; every message once | PASS | Live, and automatic: `workerKill.test.js` |
| | A worker that stands still is noticed | PASS | Automatic: `workerHealth.test.js`. `/health/ready` answers 503 after 30 seconds or 3 missed rounds, whichever is longer. The check behind the AWS alarm passes on the test server; its e-mail was never sent ([runbook](../runbooks/aws-server.md#the-alarm-for-the-worker)) |
| **S12** Files | Clean file, scanner away, another customer | PASS | Live, also in the production run: a picture in a post |
| | Blocked file | PASS | Automatic with the real scanner: `research.test.js` |
| **S13** Privacy | Nothing private in the logs | PASS | Live: 456 lines, 15 values |
| | No receipt key in the logs | PASS | Live, each on its own with a test key: the request log of the API, the log of the gateway while the API was away, and the logs of the AWS server set-up |
| | Crash reports | NOT RUN | No part sends crash reports. Check this when one is added |
| | Back button after signing out (web) | PASS | Live in Chrome, after a fix: before it, a page kept in the browser's memory showed again. `restartRestoredPage.test.js` |
| | App switcher (phone) | PASS | Live on the Android emulator in Expo Go, after a fix: an empty page while money is visible. See [04-mobile.md](04-mobile.md#the-app-switcher). `ScreenShield.test.jsx`. With the APK: only black on the review of a withdrawal |
| | Switching accounts on one phone | PASS | Live on the emulator with two customers |
| | iPhone | NOT RUN | |
| **S14** Trouble | Too many requests | PASS | Live: 120 handled, then `429` |
| | API stopped | PASS | Live: web and phone say so, show no fake data, and recover |
| | Old price | PASS | Automatic: `hardening.test.js` and the tests of both apps |
| | An old price on the running system | PASS | Live in the production run: an admin stopped the prices while the market was open, and the phone refused to send. The web held an order on an old price too. Not repeated after 09:00 WIB |
| | Orders paused by an admin | PASS | Live on the phone: it says so, and nothing is sent |
| | Firebase stopped | PASS | The release APK has no Firebase in it and did all of the above |
| **S15** Older build | Previous phone build with the new API | BLOCKED | There is no earlier released phone build. A newer APK over an older one kept working |
| | Going back to the earlier web files | NOT RUN | |
| | Going back to the earlier backend, and forward again | PASS | Live with `0c102f67`: `test:acceptance` 9 of 9 on both, sessions and an order kept, no second order. The web app was not rolled back |
| **S16** Restore | Database and files restored in an empty place | PASS | Automatic: `infra/restore-check.yml`, see the [runbook](../runbooks/backup-restore.md). Backup 15 seconds, restore and check 17 seconds. No target was decided to compare with |
| | A damaged backup is noticed | PASS | Live: one file deleted and one changed in the copy, and the check failed on both |
| | A restored worker does not send old messages again | PASS | Live in the copy: 0 messages |

### AWS

All ten are **NOT RUN**: there is no AWS account. The files they need are written and rehearsed here ([08](08-aws-readiness.md)).

| Check | What it will prove |
| --- | --- |
| **AWS01** | Account, role, region, tags and database are the ones in the release record |
| **AWS02** | Only approved testers come in, also through CloudFront's own address |
| **AWS03** | The bucket cannot be read directly, and the right build is served |
| **AWS04** | A deep link opens the app; a missing file and an unknown API address fail |
| **AWS05** | Two people behind one address never get each other's answers |
| **AWS06** | The real visitor is recognised; only the load balancer reaches the server |
| **AWS07** | After a reboot the server waits for its disk and secrets |
| **AWS08** | A code arrives by the chosen mail; without mail or scanner nobody gets through |
| **AWS09** | A restore to a separate place, checked before people come in |
| **AWS10** | The operator gets a test alarm |

### Mock data and Firebase

| Check | Result | Why |
| --- | --- | --- |
| **F01** to **F05** Market data in Firebase, its rules and its approval | NOT RUN | Proposed as out of scope: prices come from Oracle, and Firebase is only the course version of the phone app. The owner should confirm |
| **F06** One scenario over web, phone and backend | PASS | The production run. It used other numbers than the guide |
| **F07** The release uses no mock and no Firebase | PASS | Web build and release APK searched; a wrong or missing address stops the build |
| **F08** Retire an old data set | NOT RUN | Belongs to F01 to F05 |

## What must happen before a release

1. Commit, let GitHub run its checks, and build everything from that one commit.
2. Repeat this page with those builds, with a named tester and another person as reviewer.
3. Make an APK for the hosted address, and try it on a real phone.
4. Decide the final terms text, and let an ADMIN approve it.

## Write down a new check

Copy this block under "Log":

```
Test ID and part:
Build (commit) and device or browser:
Start situation (test customers only):
Expected:
Seen:
Result: PASS / FAIL / BLOCKED / NOT RUN
Evidence (no passwords, tokens or codes):
Owner and next step:
```

## Log

- **27 Dec 2026:** first full round, as in the table above.
- **27 Dec 2026:** after replacing three secrets, the schema, data and contract checks passed again.
- **27 Dec 2026:** after replacing the Oracle admin password and the container, `test:acceptance` over HTTPS passed 9 of 9 again.
- **27 Dec 2026:** this page compared with the guide and the code again. Lines added for S01 (image), S08 (late receipt), S11 (worker stands still) and S13 (receipt keys, crash reports). The unit, API, web and phone tests passed again; the live checks were not repeated.
- **27 Dec 2026, second round:** S02 in real Chrome, S13 (Back, switching accounts), S15 (going back) and S16 done. Found and fixed on the way: Back after signing out, and a test run that deleted files of DEV. All web (9,469), unit (351), API (171) and integration (148) tests pass, and `test:acceptance` over HTTPS passes 9 of 9.
- **28 Dec 2026:** the app switcher (S13) fixed and passed on the emulator. The other checks were not repeated.
- **28 Dec 2026, later:** S10 in real market hours passed. The production run with a release APK added or renewed lines in S01, S03, S04, S06, S08, S10, S12, S13 and S14. AWS01 to AWS10 and F01 to F08 added. All web (9,533), backend (373 unit, 182 API, 155 integration) and phone (315 and 51) tests pass. `test:acceptance` passes 8 of 8, as TEST and as `PAPER_PROD`.
