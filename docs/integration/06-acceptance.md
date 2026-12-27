# Acceptance checks S01 to S16

The checks come from section 10 of the deployment guides. Results of **27 December 2026** on one Windows computer.

- `PASS`: seen working. `FAIL`: seen not working. `BLOCKED`: cannot run until something else is done. `NOT RUN`: not tried.
- A skipped check is never a pass. A check with several parts has one line per part.
- "Automatic" means a test that anyone can run again. "Live" means tried by hand or with a script on the running system.

| Check | Part | Result | Evidence |
| --- | --- | --- | --- |
| **S01** Release | No secret, mock API or lab fallback in the apps | PASS | Live: web build and phone bundle searched for 9 private values |
| | Repository, image, web build and phone build are one release | NOT RUN | The image and web build were made just before the commit, and there is no phone build |
| **S02** Web address | Deep link, missing file, unknown API address, headers, cookies, caching | PASS | Automatic: `test:acceptance -- https://localhost` |
| | The same in a real browser over HTTPS | NOT RUN | The certificate must be accepted by hand first. The same build and policy passed over `http://localhost:5173` |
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
| **S09** Uncertain save | Oracle saved it, and Oracle did not save it | PASS | Automatic: `recovery.test.js` |
| **S10** Trading | Partly filled, rest cancelled, settled once | PASS | Automatic, with a test clock: `worker.test.js`. The test uses other numbers than the guide's 400 of 1,000 |
| | A fill during real market hours, seen in both apps | NOT RUN | It was a Sunday |
| **S11** Worker | Stopped, killed and started again; every message once | PASS | Live, and automatic: `workerKill.test.js` |
| **S12** Files | Clean file, scanner away, another customer | PASS | Live |
| | Blocked file | PASS | Automatic with the real scanner: `research.test.js` |
| **S13** Privacy | Nothing private in the logs | PASS | Live: 456 lines, 15 values |
| | Back button after signing out (web) | PASS | Live |
| | **App switcher (phone)** | **FAIL** | Live on Android: visible balances appear in the switcher's picture. See [04-mobile.md](04-mobile.md#the-app-switcher-problem) |
| | iPhone, and switching accounts on one phone | NOT RUN | |
| **S14** Trouble | Too many requests | PASS | Live: 120 handled, then `429` |
| | API stopped | PASS | Live: web and phone say so, show no fake data, and recover |
| | Old price | PASS | Automatic: `hardening.test.js` and the tests of both apps |
| | An old price during real market hours | NOT RUN | It was a Sunday |
| | Firebase stopped | NOT RUN | Not used on the BIONS backend |
| **S15** Older build | Previous phone build with the new API, and going back | BLOCKED | There is no earlier phone build |
| **S16** Restore | Database and files restored in an empty place | NOT RUN | Can be practised on localhost |

## What must happen before a release

1. Fix S13 on the phone, together with the first APK.
2. Decide the terms text, so a new customer can finish onboarding on the web.
3. Run S10 and S14 on a trading day (Monday to Friday, 09:00 to 15:50 WIB).
4. Practise S16.
5. Build everything from one commit and repeat this page.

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
