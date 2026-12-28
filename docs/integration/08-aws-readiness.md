# Ready for AWS?

**Not yet.** Checked on 27 December 2026 against the [AWS guide v1.1](../BIONS-Security-Integration-Deployment-Guide-AWS-v1.1.md), and on 28 December against the [four guides of version 1.2](09-four-guides-check.md). The apps and the server files work together in production mode on this computer. What is missing is an AWS account, a real phone and the decisions below. Nothing was made in AWS, and none of AWS01 to AWS10 has run.

## Decide first

| # | Decision | Why |
| --- | --- | --- |
| A1 | Which Oracle runs on AWS | **Decided on 27 December 2026: Oracle Free in a container on the private EC2 host**, for a short, closed demo ([0009](../decisions/0009-production-topology-open.md)). The other choices are [below](#the-database-choice) |
| A2 | AWS account, budget, owner, end date and a domain name | Sections 9.1 to 9.3 of the guide. Record it in [decision 0009](../decisions/0009-production-topology-open.md), which is still open |
| A3 | Who may open the demo, and how sign-in codes arrive | A closed mailbox, or Amazon's e-mail service (SES) in Singapore. The Jakarta region has no SMTP address for sending |
| A4 | The final terms text | **The way is built:** an ADMIN approves the text ([how](02-backend.md#the-terms-text)). Until then no new customer can open an account. The present text is a draft |
| A5 | "Simulasi — menggunakan uang virtual" on every screen | **Decided and done on 28 December 2026:** small text in the header of the web |

### The database choice

This project runs on Oracle **26ai**. Amazon RDS has 26ai [only as Enterprise Edition](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Oracle.Concepts.database-versions.html), and for that you must [bring your own licence](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Oracle.Concepts.Licensing.html). The guide's example, Standard Edition 2 with the licence included, stops at **21c**.

| Choice | Good | Not good |
| --- | --- | --- |
| Oracle Free in a container on the private EC2 host | The same version as here; no licence cost; backup and restore already practised | [No security patches or support](https://www.oracle.com/database/free/faq/); at most 2 CPUs, 2 GB memory and 12 GB data. Only for a short, closed demo with made-up data |
| RDS, Standard Edition 2 (19c or 21c) | Managed by Amazon, with backups; the guide's plan | The schema files need a change: 124 lines use `DROP … IF EXISTS`, which is new in 23ai. The backend's 482 SQL texts showed no 23ai syntax, but nothing was ever run on 19c or 21c |
| RDS, Enterprise Edition (26ai) | Same version, managed | Needs an Enterprise licence |

## Build or change

| # | What | Guide |
| --- | --- | --- |
| B1 | **Done, rehearsed here** ([runbook](../runbooks/aws-server.md)), in `infra/aws/`: the server's compose file, NGINX, the database set-up, the start-up service, the page rule and security headers for CloudFront, and the script that builds and publishes the web | 9.5, 9.7, 9.8, 9.9 |
| B2 | **Written, never run against AWS:** the job "Upload the image to AWS TEST" in CI sends the tested and scanned image to Amazon's registry. By hand, from `main`, without a stored key. The settings it needs in AWS and GitHub are in the [runbook](../runbooks/aws-server.md#2-upload-the-image) | 9.2, 9.6 |
| B3 | **Done, run here, not yet on GitHub:** CI scans the finished image and fails on a high or critical weak point that has a fix ([what it found](#scan-of-the-image)) | 9.6 |
| B4 | **Done:** on the server the app signs in as `bions_app`, which can read and change rows but not tables. Locally it still signs in as the owner | 4, 9.4 |
| B5 | **Not needed now:** the database is on the same host, so the connection never leaves it. A database on another machine needs TLS, which was never tried | 9.4 |
| B6 | **Done:** the set-up fills the price history (513 trading days). The two years of made-up customers (`seed:history`) stay in DEV | 9.4 |
| B7 | **Written, never run on AWS:** an e-mail when the worker stops, is stuck, or its jobs keep failing, also when the whole server is gone ([runbook](../runbooks/aws-server.md#the-alarm-for-the-worker)). Since 28 December also when the disk is over 85% full, the API does not answer through NGINX or the mailbox is away. It says nothing about costs: set a budget alarm in AWS | 12 |
| B8 | An APK that uses the AWS address, tried on a real phone. A test APK worked on the emulator on 28 December ([04](04-mobile.md#the-release-apk-28-december-2026)) | 9.10 |

## Values in the guide that do not fit this project

The files in `infra/aws/` already use the right ones. This list is for reading the guide next to them.

| The guide | What happens here | Use |
| --- | --- | --- |
| `FILES_ROOT=/var/lib/bions/files` | **Ignored without a message.** PDFs and uploads go into the container and are lost with the next release | `FILE_STORAGE_DIR` with the same path |
| No `EMAIL_ENABLED` | The API refuses to start | `EMAIL_ENABLED=true` and the `SMTP_…` settings |
| Four `VITE_…` settings | The web app does not start | `frontend/.env.aws`: also `VITE_API_MODE=real` and the four write switches. `VITE_ENABLE_AI` stays off until [0010](../decisions/0010-retention-privacy-open.md) is decided |
| The CloudFront page rule | `/forgot-password`, `/forgot-password/staff`, `/terms` and `/privacy` give an error | `infra/aws/page-rule.js`: everything except the API, the assets and files in the root opens the app |
| All of `assets/` cached for a year | 95 logos, icons and pictures there keep the same name, so people would keep old ones. The local gateway does this too | `infra/aws/publish-web.sh`: a year only for `index-*.js` and `index-*.css`, `no-cache` for the rest |
| `EXPO_PUBLIC_API_URL` with `/api/v1` | The phone has no server address | `EXPO_PUBLIC_API_BASE_URL` without `/api/v1` |

## Checks that still have to run

- **After the commit:** one commit for all builds (S01), and the checks on GitHub.
- **On a real phone:** the APK for the AWS address, and later an older phone build (S15).
- **On AWS:** AWS01 to AWS10, and a restore there (S16).

## Already fits

| What | How it was checked |
| --- | --- |
| The image: not root, fixed Node version, no secrets, same start command as the guide | Dockerfile, CI |
| The settings for TEST, three proxies and SES in Singapore are accepted | The guide's values given to `src/config.js` |
| `TRUST_PROXY=3` finds the real visitor, also when the visitor sends a false address | A small Express server with the guide's header chain |
| `/health/ready` tells nothing private | `health.routes.js` |
| One HTTPS address for web and API, safe cookies, private answers never cached | `test:acceptance` over HTTPS, 9 of 9 |
| Leaked secrets replaced; backup, restore and going back practised on localhost | [05](05-gateway-and-security.md), [runbook](../runbooks/backup-restore.md) |
| All automatic checks on `main` pass | GitHub, `494bfeef` |

## Rehearsal of the server

On 27 December 2026, on this computer, from an empty disk, with stand-ins for AWS, CloudFront and the load balancer:

| Check | Result |
| --- | --- |
| Empty disk to a filled database | PASS, about 30 seconds. A second set-up is refused |
| `test:acceptance` through three proxies, with the limited database user | PASS, 8 of 8 (over HTTP) |
| Publishing the web | PASS: 99 files, each with the right type and cache time, `index.html` last. It refuses another account, a public bucket, a bucket without versions, and a kind of file it does not know |
| Every address of the web app, also reloaded and also one that does not exist | PASS, the app opens. A missing asset or API address is an error, never a web page |
| In a browser, with the real page rule and headers | PASS: sign-in with a code, a reloaded stock page, all pictures, ordering on, assistant off |
| The app's user tries to drop, change, empty or create a table, or to switch off a ledger rule | PASS, all refused |
| Only `/api/v1/` and `/health/ready` answer; no other address, no plain HTTP, no TLS 1.1 | PASS |
| The sign-in limit follows the real visitor, also behind a false address | PASS |
| No data disk, or an image without a digest | PASS, it refuses to start |
| New API container, stop and start, and a copy of the disk on a "new server" | PASS, same rows and files |

**Not covered:** a real EC2 host, its start-up service (`bions.service`), Secrets Manager, ECR, the load balancer and CloudFront.

**Again on 28 December 2026,** with the changes since then, the release APK and the virus scanner switched on: `test:acceptance` 8 of 8, and every function tried by hand ([09](09-four-guides-check.md)).

## Rehearsal of the alarm

On 27 December 2026, with the real worker and Oracle, and a stand-in for the AWS command:

| The worker | Message to CloudWatch |
| --- | --- |
| Works | Sent |
| Frozen | Not sent, after 5 seconds |
| Runs, but the database is gone | Not sent, and it names the failing jobs. The worker itself kept running, so "is it running" would have missed this |
| Works again after either one | Sent |
| Stopped, or removed | Not sent |

**Not covered:** CloudWatch, the e-mail, and the timer on a real host. The timer and service files passed the check of systemd 259.

## Scan of the image

Grype 0.124.0 on 27 December 2026, on this computer. Serious means high or critical; one weak point counts once for every package that has it.

| Image | Serious, a fix exists | Serious, no fix |
| --- | --- | --- |
| Before: Node 24.21.0 | **81** | 33 |
| Node 24.24.0 | 22, all in npm's own packages | 33 |
| Now: Node 24.24.0 without npm and yarn | **0** | 32 |

**What stays:** 19 different weak points (3 critical) in Debian 12's own packages, such as `perl-base`, `libc6` and `gzip`. Debian has no fix for them in this version, so CI does not fail on them. The server starts only Node, never perl or gzip, but it does use `libc6`. That is one more reason to keep this demo short and closed. For a longer life, try a Node image on a newer Debian first.

New weak points become known every day. So this check can turn red without a change in the code; the answer is usually a newer Node image in `backend/Dockerfile`.

## Log

- **27 Dec 2026:** first check. All local containers were stopped afterwards; the tests were not run again.
- **27 Dec 2026, later:** Oracle Free on EC2 chosen; server files written and rehearsed; backend tests passed (527 without and 148 with Oracle).
- **27 Dec 2026, later:** the CloudFront page rule and headers and the AWS web build added and rehearsed together with the server. All 9,473 web tests passed; 8 slow ones ran out of time while three parts ran at once, and passed on their own.
- **27 Dec 2026, later:** the image scan and the upload job added; the image moved to Node 24.24.0 without npm and yarn. The API and worker from the new image passed the contract run (26 of 26) against Oracle; the scan refuses the old image. The upload was only rehearsed with stand-ins. The unit, API and integration tests have not run on Node 24.24.0 yet: GitHub does that.
- **27 Dec 2026, later:** the alarm for the worker added and rehearsed. A backend unit test keeps its check in step with the worker's health answer.
- **28 Dec 2026:** compared with the four guides of version 1.2 and rehearsed again in production mode, with a release APK. The unit, API and integration tests passed on this computer; GitHub has not run them on the new image yet.
