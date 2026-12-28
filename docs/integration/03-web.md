# Step 3: web

**State: done on localhost, and tried in production mode** with the files of the AWS server.

The browser talks to one address only. In development Vite passes `/api` on to the API; in the gateway build Caddy does. That is needed, because the sign-in cookies are `SameSite=Strict`: with the web and the API on different sites, people would be signed out at every reload.

## What changed

| Change | Why |
| --- | --- |
| `npm run build:gateway` with `frontend/.env.gateway` | A production build for the real backend. The file holds public values only |
| `npm run build:aws` with `frontend/.env.aws` | The same for the [AWS TEST server](../runbooks/aws-server.md), without the assistant |
| `frontend-real` in `.claude/launch.json` switches the four write flows on | They were checked, see below |
| A refused request (`429`) on an order, a cancel or a new run says that nothing was sent | It was shown as "result unclear" |
| "Data lama" shows only while the market trades | After the close, the last price is simply the last price |
| A page that the browser brings back from its memory is hidden and loaded again (`src/app/restartRestoredPage.js`) | After signing out, Back could show the portfolio or the settings again |

## The four write flows on the real backend

Checked on **27 December 2026** in a browser with a new test customer. In each "lost reply" test, a small proxy threw the server's answer away after the server had already saved the change.

| Flow | Switch | Normal | Lost reply | Result |
| --- | --- | --- | --- | --- |
| Send an order | `VITE_ENABLE_ORDER_SUBMISSION` | A double click made one order | Found again, no second order | PASS |
| Cancel an order | `VITE_ENABLE_ORDER_CANCEL` | The hold was released | Found again | PASS |
| Start a new run | `VITE_ENABLE_RUN_RESET` | Run 2 became active | Found again, one new run | PASS |
| Top up and withdraw | `VITE_ENABLE_TRANSFERS` | The balance changed once | Found again, no second transfer | PASS |

The switches stay **off by default**, so a build with a missing setting cannot send anything. They are on in `.env.gateway` and `frontend-real`.

An order that fills was seen on 28 December. See S10 in [06-acceptance.md](06-acceptance.md).

## Changes of 28 December 2026

From the check against the [four guides of version 1.2](09-four-guides-check.md).

| Change | Why |
| --- | --- |
| "Simulasi — menggunakan uang virtual" in small text in the header | All four guides ask for it |
| Terms and privacy come from the server, and only when [an ADMIN approved them](02-backend.md#the-terms-text) | New customers can finish onboarding |
| "Ganti sandi" in the settings | A stolen password could not be replaced |
| A transfer without a clear answer is remembered for six hours, also after a reload. The customer checks it first, or lets it go after a warning | A second try could move the money twice |
| Signing out without a connection says that the session may still be open on the server | It looked finished |
| The order review asks for a fresh price when it opens | On a page that was open for a while, every review began with "Harga terakhir sudah lama" |
| `npm run build` without settings stops with a message | It made a build that could not work. Use `build:gateway`, `build:aws` or `build:demo` |

## Other checks on 27 December 2026

| Check | Result |
| --- | --- |
| All web tests | PASS: 9,469 in 374 files |
| ESLint, `build:gateway` | PASS |
| Finished build under its security policy (CSP): signed in and opened 12 pages | PASS: nothing was blocked |
| Tokens in the browser | PASS: nothing in local or session storage, and cookies that scripts cannot read |
| Two tabs, and signing out in one of them | PASS |
| Back button after signing out | **FAIL at first**, when the earlier page had been fully loaded. PASS after the fix: twice Back gives the sign-in page, and no private page shows in between |
| https://localhost in real Chrome | PASS: a deep link, sign-in with a code, 14 pages each fully loaded, sign-out. TLS 1.3, both cookies `Secure`, `HttpOnly` and `SameSite=Strict`, and no address other than `https://localhost` was used |
| API stopped while the page is open | PASS: "Layanan belum dapat dihubungi", no fake data; works again after a reload |
| No private value or mock API in the build | PASS |

## Open

| What | Who |
| --- | --- |
| The final terms text. The present one says that it is a draft | Owner of the legal text |
| No automatic test in a real browser; those walks are done by hand | Before a release |
| Other browsers than Chrome | Before a release |
| The public site on Vercel still runs on demo data | Needs a hosted backend |

## Log

- **28 Dec 2026:** the changes above. 9,533 tests in 377 files pass. All customer pages and the staff pages of five roles opened in production mode without an error.
- **27 Dec 2026:** the web ran on the real backend for the first time with all write flows on.
- **27 Dec 2026:** checked in real Chrome over HTTPS, in a temporary profile that trusts only the certificate of the gateway. That showed the problem with Back; it was fixed, and seen failing again with the fix taken out.
- **27 Dec 2026:** one test (`stockDetail.integration.test.jsx`) failed once on a busy computer, because it did not wait for a button. It waits now.
