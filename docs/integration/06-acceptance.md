# Acceptance checks S01 to S16

The checks come from section 10 of the deployment guides. Results of **27 December 2026** on one Windows computer.

- `PASS`: seen working. `FAIL`: seen not working. `BLOCKED`: cannot run until something else is done. `NOT RUN`: not tried.
- A skipped check is never a pass. A check with several parts has one line per part.
- "Automatic" means a test that anyone can run again. "Live" means tried by hand or with a script on the running system.

| Check | Part | Result | Evidence |
| --- | --- | --- | --- |
| **S01** Release | No secret, mock API or lab fallback in the apps | PASS | Live: web build and phone bundle searched for 9 private values |
| | The image has the code of the commit | PASS | Live: all 188 files of `backend/src` in the image are equal to `480a15af` |
| | Web build and phone build are from the same commit | NOT RUN | The web build was made just before the commit and not compared; there is no phone build |
| **S02** Web address | Deep link, missing file, unknown API address, headers, cookies, caching | PASS | Automatic: `test:acceptance -- https://localhost` |
| | The same in a real browser over HTTPS | PASS | Live in Chrome, with a temporary profile that trusts only this certificate: see [03-web.md](03-web.md#other-checks-on-27-december-2026) |
| **S03** Sign-in | New device, wrong code, right code, strange origin | PASS | Automatic: `test:acceptance` |
| | Expired code | PASS | Automatic: `backend/test/api/devices.test.js` |
| **S04** Sessions | Two tabs, and signing out in one of them | PASS | Live in the browser; `refreshCrossTab.test.js` |
| | Signing out during a refresh | PASS | Automatic: `mobile/bions-mobile/tests/logout.test.mjs`, web sign-out tests |
| | Phone removed from the web, then started again | PASS | Live on the emulator; automatic in `test:acceptance` |
| **S05** Access | A second customer and staff roles | PASS | Automatic: integration tests and `test:acceptance` |
| **S06** One order | Bought on the phone, the same order in the browser | PASS | Live, and automatic in `test:acceptance` |
| **S07** Double confirm | Two quick clicks make one order | PASS | Live in the browser; `orderSend.integration.test.jsx` |
| | Same key again, and the same key with a changed order | PASS | Automatic: `recovery.test.js`, `trading.test.js` |
| **S08** Lost reply | The order is found again, and there is no second one | PASS | Live on web and phone; automatic in `test:acceptance` |
| | The receipt is not there yet, and comes later | PASS | Automatic, with a simulated server: `orderRecoveryApi.test.js` (web), `submit.test.mjs` (phone) |
| **S09** Uncertain save | Oracle saved it, and Oracle did not save it | PASS | Automatic: `recovery.test.js` |
| **S10** Trading | Partly filled, rest cancelled, settled once | PASS | Automatic, with a test clock: `worker.test.js`. The test uses other numbers than the guide's 400 of 1,000 |
| | A fill during real market hours, seen in both apps | NOT RUN | It was a Sunday |
| **S11** Worker | Stopped, killed and started again; every message once | PASS | Live, and automatic: `workerKill.test.js` |
| | A worker that stands still is noticed | PASS | Automatic: `workerHealth.test.js`. `/health/ready` answers 503 after 30 seconds or 3 missed rounds, whichever is longer. Nobody gets an alarm yet: that comes with the platform |
| **S12** Files | Clean file, scanner away, another customer | PASS | Live |
| | Blocked file | PASS | Automatic with the real scanner: `research.test.js` |
| **S13** Privacy | Nothing private in the logs | PASS | Live: 456 lines, 15 values |
| | No receipt key in the logs | PASS | Live, each on its own with a test key: the request log of the API, and the log of the gateway while the API was away |
| | Crash reports | NOT RUN | No part sends crash reports. Check this when one is added |
| | Back button after signing out (web) | PASS | Live in Chrome, after a fix: before it, a page kept in the browser's memory showed again. `restartRestoredPage.test.js` |
| | **App switcher (phone)** | **FAIL** | Live on Android: visible balances appear in the switcher's picture. See [04-mobile.md](04-mobile.md#the-app-switcher-problem) |
| | Switching accounts on one phone | PASS | Live on the emulator with two customers |
| | iPhone | NOT RUN | |
| **S14** Trouble | Too many requests | PASS | Live: 120 handled, then `429` |
| | API stopped | PASS | Live: web and phone say so, show no fake data, and recover |
| | Old price | PASS | Automatic: `hardening.test.js` and the tests of both apps |
| | An old price during real market hours | NOT RUN | It was a Sunday |
| | Firebase stopped | NOT RUN | Not used on the BIONS backend |
| **S15** Older build | Previous phone build with the new API | BLOCKED | There is no earlier phone build |
| | Going back to the earlier backend, and forward again | PASS | Live with `0c102f67`: `test:acceptance` 9 of 9 on both, sessions and an order kept, no second order. The web app was not rolled back |
| **S16** Restore | Database and files restored in an empty place | PASS | Automatic: `infra/restore-check.yml`, see the [runbook](../runbooks/backup-restore.md). Backup 15 seconds, restore and check 17 seconds |
| | A damaged backup is noticed | PASS | Live: one file deleted and one changed in the copy, and the check failed on both |
| | A restored worker does not send old messages again | PASS | Live in the copy: 0 messages |

## What must happen before a release

1. Fix S13 on the phone, together with the first APK.
2. Decide the terms text, so a new customer can finish onboarding on the web.
3. Run S10 and S14 while the market trades (WIB): Monday to Thursday 09:00–12:00 and 13:30–15:50, Friday 09:00–11:30 and 14:00–15:50. The calendar is closed on 31 December 2026 and 1 January 2027, so the next days are 28, 29 and 30 December, and then from 4 January.
4. Build everything from one commit and repeat this page.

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
