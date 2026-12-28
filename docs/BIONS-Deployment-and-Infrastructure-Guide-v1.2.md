# Deployment & Infrastructure Guide

**BIONS · Guide 2 of 4 · Version 1.2 · 27 December 2026**

**First release** — Publish React through CloudFront and a private S3 bucket. Put the API and worker on one private EC2 instance for the initial TEST demonstration. Use encrypted EBS for the existing private file adapter and private RDS for Oracle if it passes compatibility checks. The phone uses the same HTTPS API.

**Where to start** — Read the design in section 2, verify the target in section 7, follow [the AWS deployment steps](#9-aws-test-deployment) and keep [the recovery instructions](#12-operations-and-recovery) open. The examples describe one AWS setup. They do not create resources just by opening this file.

**Scope** — Paper trading with synthetic users and virtual funds. Keep **Simulasi — menggunakan uang virtual** visible on every screen. The application stack is React and React Native in JavaScript, one Node.js and Express API, a separate worker and Oracle. No live broker, bank connection or real transfer is included.

**Before use** — This guide expands the BIONS AWS guide v1.1. It describes a proposed implementation and expected checks. Verify the selected repository commit and `backend/docs/openapi.yaml` before release. No live service, signed build or cloud account has been certified here.

**Companion guides** · [Security Developer Guide](BIONS-Security-Developer-Guide-v1.2.md) · [Mock Data & Firebase Integration Guide](BIONS-Mock-Data-and-Firebase-Integration-Guide-v1.2.md) · [Integration & Security Testing Guide](BIONS-Integration-and-Security-Testing-Guide-v1.2.md)

## Contents

- [1. Release baseline](#1-release-baseline)
- [2. Architecture](#2-architecture)
- [3. Assign infrastructure ownership](#3-assign-infrastructure-ownership)
- [4. Record one release manifest](#4-record-one-release-manifest)
- [5. Decide the maintenance window](#5-decide-the-maintenance-window)
- [6. CI and release permissions](#6-ci-and-release-permissions)
- [7. Environment preflight](#7-environment-preflight)
- [8. Local checks](#8-local-checks)
- [9. AWS TEST deployment](#9-aws-test-deployment)
- [10. Acceptance tests](#10-acceptance-tests)
- [11. Release and promotion](#11-release-and-promotion)
- [12. Operations and recovery](#12-operations-and-recovery)
- [13. Release record](#13-release-record)
- [14. References](#14-references)

### First deployment checklist

- [ ] Confirm the release commit, check the earlier secret rotation and compare both clients with the same API specification.
- [ ] Confirm the AWS account, region, cost owner, network routes, Oracle licence and verified login mail path.
- [ ] Prepare isolated Oracle data, a private EBS directory and versioned S3 web bucket. Confirm the scanner before enabling uploads.
- [ ] Run the API and worker. Verify database readiness and a completed background job.
- [ ] Test CloudFront, ALB and WAF routing. Publish the React build over HTTPS. Install a signed mobile preview pointed at the same TEST host.
- [ ] Prove one order appears on both clients. Repeat with a lost reply and verify one hold.
- [ ] Save redacted evidence, the rollback version and the release decision in section 13.

## 1. Release baseline

### Decide which code you are deploying

The backend summary and review dated 11 December describe `docs/fix-doc-errors` at `62fc226`. At that time, `main` was `f4406e0` and PRs 23–25 were still separate. The newer report describes 128 API operations and 16 worker jobs. These counts help identify the snapshot. They say nothing about the revision currently deployed.

1. Record the approved backend commit, web commit, mobile commit and shared package version. Check which fixes actually reached that release. A branch name can move.
2. Read `backend/README.md`, `RUN-AND-TEST.md`, `backend/docs/openapi.yaml`, the lockfiles and the environment example from that revision. Record a checksum of the API specification. Read the Dockerfile entry point before using the deployment example.
3. Compare the contract with both clients. If an endpoint, permission or response differs, resolve it with the backend owner and add a test. Keep the affected action disabled until the difference is resolved.
4. **Verify earlier credential exposure was contained.** Project notes flagged a previously committed DEV `.env`. Find the rotation record. If there is no proof, replace exposed credentials at their source, retire compromised signing keys, revoke affected sessions, check access logs and review any reuse across environments. Removing the file from the branch does not revoke a credential. Never paste old values into a ticket.

| Area | Documented starting point | Check before use |
| --- | --- | --- |
| Runtime | Node.js 24, Express 5, ES modules, Zod 4, Oracle Thin driver | Match the tested patch and lockfiles. Check the actual entry points. |
| Database | The Python generator uses `database_template/tools/schema_v11.json`. Both processes compare tables and columns with `backend/src/db/schemaManifest.json`. | Check constraints, triggers, indexes and reference rows separately. Use one schema workflow. The older Flyway proposal is superseded for this branch. |
| Integration tests | Oracle and ClamAV suites, Bruno contract tests and data checks are described in the review. | Rerun on the release commit. The documented image secret scan still needs a separate check for vulnerable packages. |
| Open issues | D04 covers an uncertain Oracle commit. D15 covers hosting, TLS, registry and recovery. D16 covers privacy, retention and support access. | Assign an owner and collect evidence. A simulated lost HTTP reply cannot close D04. |
| Optional features | D05 covers external login and recovery. D13 covers the assistant. Push delivery was a logging stub. D19 leaves `returnPercent` empty. | Keep unverified features off. Display `Belum tersedia` for a missing return. Do not request push permission for a logging stub. |

### Choose the right environment

| Target | Data and access | Release rule |
| --- | --- | --- |
| Local DEV | Disposable Oracle schema, Mailpit, synthetic accounts, developer device | Keep development servers private. Use the local test fixtures only here or in a separate lab. |
| Firebase lab | Isolated Firebase project or Emulator Suite | Fictional data only. Distinct build identity and access rules. No BIONS credentials. |
| Hosted TEST | `NODE_ENV=production` with `BIONS_ENV=TEST`, dedicated Oracle credentials and synthetic users | Run the actual API and worker. Restrict access to testers. This is the recommended demo target. |
| PAPER_PROD | `NODE_ENV=production` with `BIONS_ENV=PAPER_PROD` | Separate database, identities, keys, files, mail, monitoring and backups. Real identities require additional privacy and security review. Funds stay virtual. |

Never point a test runner, seed script or classroom reset at PAPER_PROD. Use different network permissions and database grants so a mistaken environment variable cannot grant that access.

## 2. Architecture

Use one public hostname, `trade-test.example.com`, for both clients. Replace the example domain with a domain you control. CloudFront routes each request by path. This preserves the browser's cookie flow while the phone continues to use its own session.

```mermaid
flowchart TD
    Web["React web"] --> Edge["CloudFront with AWS WAF"]
    Phone["React Native"] --> Edge
    Edge -->|Web files| Bucket["Private S3 web bucket"]
    Edge -->|API| ALB["Application Load Balancer"]
    ALB --> Proxy["NGINX on private EC2"]
    Proxy --> API["Express API container"]
    API --> DB[("Private RDS for Oracle")]
    Worker["Worker container on EC2"] --> DB
    API --> Disk["Encrypted EBS file directory"]
    Worker --> Disk
    Worker --> Scan["Private file scanner"]
    Worker --> Mail["Approved email service"]
```

### What goes where

| Service | First TEST deployment | Why it matters |
| --- | --- | --- |
| Route 53 and AWS Certificate Manager (ACM) | A public site name for CloudFront and a second DNS name for its load balancer origin | Each TLS connection needs a matching certificate. Existing authoritative DNS is also usable. |
| CloudFront and AWS WAF | One distribution, private tester access policy, separate static and API behaviours | Only fingerprinted static assets get long cache lifetimes. A login response or private balance must never be shared. |
| Amazon S3 | One private, versioned bucket for the compiled React site, readable through CloudFront Origin Access Control (OAC) | No public website endpoint. No account documents, backups, access keys or source repository. |
| Application Load Balancer (ALB) | One HTTPS listener forwarding only permitted API paths from this distribution | The load balancer checks the API target and separates the public entry point from the EC2 instance. |
| Amazon EC2 and Elastic Container Registry (ECR) | One private Linux instance runs the Express API and worker as two containers from one reviewed ECR image. NGINX terminates target TLS. | One instance keeps the first deployment simple. An instance or Availability Zone failure interrupts both processes. |
| Amazon RDS for Oracle | Proposed private managed database for accounts, sessions, holds, receipts, journals and jobs | Preserve Oracle and the existing SQL. Verify edition, engine, region, privileges and network compatibility before choosing it. |
| Elastic Block Store (EBS) | Dedicated encrypted data volume mounted on the instance | Preserves the current disk-based file adapter. A second instance cannot assume it shares these files. |
| AWS IAM, Secrets Manager and Systems Manager | Temporary access, controlled secret retrieval and Session Manager administration | No SSH exposure or long-lived AWS access keys in clients. |
| CloudWatch, CloudTrail and AWS Budgets | Health alarms, selected audit events and cost notifications | A working web page does not prove that settlement is running or costs are within budget. |

**Keep application responsibilities clear.** Both clients share JavaScript validation, formatting and status mapping. Only Express authorises the requested action. The worker processes background work through Oracle. The server decides balances, holds and settlement. Firebase stays in the separate lab described in the [Mock Data & Firebase Integration Guide](BIONS-Mock-Data-and-Firebase-Integration-Guide-v1.2.md). Deploy the native app through the existing signed Expo workflow. S3 holds the web build.

**Live updates.** Start with REST. If Socket.IO is introduced later, configure a separate authorised real-time path, origin routing and reconnect tests. Recheck room membership after revocation and reload current order state from Express. A notification is never the authority for a trade.

**Design for growth.** Before adding a second EC2 instance, move shared documents to a tested private storage adapter, verify shared rate limits and prove worker claims survive overlap. Section 11 covers the wider paper release. This design is a recommendation for TEST, with no availability guarantee.

## 3. Assign infrastructure ownership

Use a single owner for each deployment change and a reviewer for each promotion. Avoid two independent sources of configuration for the same resource. If the team already uses CloudFormation, CDK or Terraform, store the desired settings there and reconcile any console changes.

| Responsibility | Release input | Evidence the next person needs |
| --- | --- | --- |
| Platform | AWS account alias, VPC, domains, certificates, access policy and budget | Approved environment inventory and private admin access check |
| Database | Engine and licence, tested schema, migration identity, TLS material, backups | Compatibility report, data checks and recoverable restore point |
| Backend | API and worker entry points, digest, readiness, configuration and feature switches | API result, a completed worker job and schema compatibility range |
| Web | Public build settings, React build, fingerprinted assets and cache policy | Build checksum and S3 versions of stable files |
| Mobile | App identifier, update channel, approved API URL, signing access and package | Signed build IDs and installed device record |
| QA and release lead | Agreed scope, evidence and decision | Launch or hold decision, operator, fallback version and retest window |

## 4. Record one release manifest

Use a private manifest to tie together artifacts that must be compatible. Give it one immutable release ID. Store references to secrets, never values, in a separately restricted configuration inventory. Replace every placeholder in this template with the candidate’s verified reference.

```json
{
  "release": "TEST-R17",
  "environment": "TEST",
  "regionCandidate": "ap-southeast-3",
  "accountAlias": "<approved TEST alias>",
  "source": {
    "backend": "<commit>",
    "frontend": "<commit>",
    "mobile": "<commit>",
    "shared": "<version>",
    "openApiSha256": "<digest>"
  },
  "artifacts": {
    "ecrImage": "<approved registry reference with digest>",
    "webChecksum": "<checksum>",
    "indexVersion": "<S3 object version>",
    "distributionRevision": "<revision>",
    "androidBuild": "<build ID>",
    "iosBuild": "<build ID or documented omission>"
  },
  "database": {
    "schema": "<revision>",
    "lastRestoreTest": "<restricted report reference>",
    "supportsPreviousWorker": "<verified yes or no>"
  },
  "fallbackRelease": "<last compatible manifest>",
  "decision": "HOLD"
}
```

Save the manifest, test results and approval separately from public web assets. If the effective build, schema, edge configuration, permission boundaries or supported mobile set changes, record a new candidate and repeat affected checks.

## 5. Decide the maintenance window

A one-instance setup makes a brief outage possible. Schedule changes with reviewers. Before touching the current deployment, establish the previous compatible artifact, a database restore point and the person who can pause new activity. If the candidate needs incompatible schema changes, plan a forward repair before starting.

| Change | First action | Reopen only after |
| --- | --- | --- |
| Web-only update | Keep the previous HTML version and its hashed assets. | A deep link, login and the previous supported client still work. |
| API or worker | Pause affected new work and drain in-flight transactions and claims safely. | Both process versions are compatible, the queue advances and data checks pass. |
| Database expansion | Apply additive changes with the migration role once. Check old and new manifests. | Old supported clients and the new services both read correctly. |
| CloudFront or WAF | Capture the distribution and web ACL revisions and test intended paths. | The new configuration has propagated and errors keep their correct status. |
| Credential rotation | Provision the replacement in the intended account and plan consumer refresh. | All authorised consumers use the new secret and the previous credential is retired when safe. Compromised secrets require immediate removal. |

## 6. CI and release permissions

Use separate jobs for source verification, integrated tests, packaging, TEST deployment and promotion. The exact workflow file depends on your existing repositories. The following jobs describe their interfaces and stopping conditions.

| Job | Trigger and minimum access | What it checks or publishes |
| --- | --- | --- |
| Verify | Pull request with read-only repository access | Lockfile install, JavaScript lint, contract drift, unit and API tests. No access to a shared database or deployment secrets. |
| Package | Reviewed commit on a trusted runner | Build and scan the ECR candidate and React distribution. Retain checksums, dependency inventory and scan results. |
| Integrate | Trusted isolated environment | Run the exact candidate API image, disposable Oracle schema, scanner, worker and Bruno tests. Fail on skipped required tests. |
| Deploy TEST | Protected TEST environment with its own OIDC role | Apply compatible schema and deploy the reviewed digest. Start the worker, publish web assets and install signed mobile previews. |
| Verify TEST | Named reviewer and limited operator | Record the checks in section 10, compare release IDs and rehearse rollback. |
| Promote | Separate PAPER_PROD approval and scoped credentials | Promote compatible artifacts. Rebuild and recheck any client whose public environment differs. |

Use a concurrency group per target environment. Allow an active deployment to finish its safe checkpoint before another starts. Use ephemeral build credentials. A deployment role should not grant itself additional access. Keep private operational output, raw environment files and test inboxes outside CI artifacts.

## 7. Environment preflight

Before taking the first write action in a new environment, compare the planned target against the release record.

- [ ] The approved role returns the expected TEST account ID and region. No production role or database target is available to this job.
- [ ] The intended DNS zone, hostnames, VPC, certificate regions, instance identity and Oracle endpoint match.
- [ ] The web bucket and registry are dedicated to the release environment. Customer documents cannot be published from this bucket.
- [ ] Email verification, scanner, worker, alerting and recovery paths have owners. A disabled feature is explicitly unavailable in the UI.
- [ ] Each client uses the same real REST contract. Firebase appears only in the isolated fixture lab. No secrets appear in public settings.
- [ ] The operator can pause new submissions, access the previous manifest and stop on any failed check. The budget owner has agreed to the resource lifetime.

Use the local steps below to prove that the chosen revision works before introducing AWS routing.

## 8. Local checks

Use the selected revision's commands if script names differ. These examples assume a repository with `backend/`, `frontend/` and `mobile/`, each with its own npm lockfile. With npm workspaces, install once at the root and run the equivalent workspace scripts.

**First terminal, repository root.** Check the target and scripts before starting a service. Provision a disposable DEV schema using the checked-out instructions. Set up Mailpit or a controlled mailbox for new-device codes. Start ClamAV if exercising uploads.

```bash
set -eu
git rev-parse HEAD
node --version
npm --version
test -r backend/docs/openapi.yaml
sha256sum backend/docs/openapi.yaml
cd backend
npm ci
npm run
npm run check:openapi
npm run db:check
npm run dev
```

**Other terminals.** Start each row from the repository root after the configuration is ready.

| Terminal | Command | Expected result |
| --- | --- | --- |
| Worker | `cd backend && npm run worker:dev` | Independent worker connects to the same DEV schema. |
| Web | `cd frontend && npm ci && npm run dev` | Vite serves the SPA. The proxy preserves `/api/v1`. |
| Mobile | `cd mobile && npm ci && npx expo start` | A compatible development client can reach Express. |
| Private health | `curl -fsS http://127.0.0.1:3000/health/ready` | The documented readiness check succeeds. Verify its actual path first. |

On Windows PowerShell, use `Get-FileHash backend/docs/openapi.yaml -Algorithm SHA256` for the checksum and `curl.exe` for curl examples. The server deployment examples assume a Linux shell.

- The local website usually uses `http://localhost:5173` and Vite preview uses `http://localhost:4173`. List only the exact origins needed for DEV. Serve the release through the gateway.
- The Android emulator can use `10.0.2.2` to reach its host. A physical phone's localhost points to itself. Prefer approved HTTPS or trusted USB forwarding in development. Never ship a cleartext exception or publish Metro, Mailpit or Oracle for a demo.
- Sign in separately on both clients. Check the identity, environment, selected account and active run. Start with a read. Move to a controlled order only after both clients display consistent server data.

## 9. AWS TEST deployment

### 9.1 Plan the release

Start in a dedicated AWS TEST account. These instructions combine AWS console settings with Bash examples. The publishing check also uses Python 3. The examples assume AWS CLI v2, temporary credentials, a standard commercial AWS account and regional services in Jakarta (`ap-southeast-3`). The region is a candidate. Confirm availability, capacity, data handling and cost in the intended account before provisioning.

| Order | Work | What must be true before continuing |
| --- | --- | --- |
| 1 | [Account and access](#92-account-and-access) | Correct AWS identity, region, budget and roles |
| 2 | [Network and certificates](#93-network-and-certificates) | Private application and database paths, DNS validation and administrative access |
| 3 | [Oracle and email](#94-oracle-and-email) | Schema compatibility and a working code-delivery route |
| 4 | [EC2 and files](#95-ec2-and-files) | Protected host, persistent files and service configuration |
| 5 | [Build and ECR](#96-build-and-ecr) | Tested backend digest, verified web bundle and matching contract |
| 6 | [Start the services](#97-start-the-services) | API ready, worker progressing and ALB target healthy |
| 7 | [CloudFront and S3](#98-cloudfront-and-s3) | Origin protection, routing and reviewer access in place |
| 8 | [Publish React](#99-publish-react) and [install mobile](#910-mobile-preview) | One signed preview and one browser session using the same API |
| 9 | [Acceptance tests](#10-acceptance-tests) | Release evidence, failure recovery and rollback checked |

**Estimate first.** Price the chosen Oracle edition and licence, EC2, EBS snapshots, ALB, NAT or interface endpoints, public IPv4, WAF, CloudFront, S3 requests and storage, logs, secrets, backups and outbound traffic. Compare a short-lived TEST deployment with a full month using the [AWS Pricing Calculator](https://calculator.aws/). Set an owner, cost allocation tags and a cleanup date. Configure AWS Budgets notifications for actual and forecast spend. An alert alone does not stop resources.

**Decisions to close before provisioning**

| Question | Default for the first TEST build | When to change it |
| --- | --- | --- |
| Which region? | Jakarta as a candidate for the regional resources | Confirm the required Oracle offering, service quotas, data handling and total cost. CloudFront is global. |
| Where is Oracle? | Private RDS for Oracle if compatible | Retain an approved existing Oracle service when private connectivity and tests pass. Never create a second system of record. |
| How will login codes arrive? | Private test mailbox for a closed demonstration | Use the SES API for Jakarta or an approved SMTP region for external delivery. |
| Who can open the demo? | Reviewers on approved network ranges | Agree on a tested VPN exit before a mobile demonstration away from the office. |

### 9.2 Account and access

1. Enable MFA for privileged access. Use IAM Identity Center or another approved temporary sign-in path. Keep root access for exceptional account tasks. Use separate TEST and PAPER_PROD roles and secrets.
2. Confirm the target region is enabled. Tag resources with `Project=BIONS`, `Environment=TEST`, an owner and an expiry date. Check account quotas before creating the load balancer or database.
3. Have the platform owner create the following roles. Scope access by resource ARN, environment and operation. Keep the identity that changes IAM policies separate from app release automation.

| Identity | Allow | Keep separate |
| --- | --- | --- |
| Infrastructure operator | Reviewed networking, ACM, Route 53, WAF, CloudFront, EC2, storage and database changes | Runtime business credentials and unrestricted customer reads |
| GitHub Actions build role | Push to the named ECR repository and check the resulting digest and scan | Production secrets, IAM administration and database access |
| TEST web publisher | Read web bucket settings, list and publish only approved web objects, verify the owner | Private documents, broad deletion, bucket policy changes and secret retrieval |
| TEST host instance profile | Session Manager, ECR pull, approved CloudWatch destinations and read-only access to named runtime secrets | ECR push, infrastructure changes and access to all secrets |
| Database migration identity | Apply approved schema changes for the chosen environment | Running the API and worker |
| Release operator | Use approved deployment automation or restricted Systems Manager sessions on tagged hosts | Open SSH access and arbitrary commands on unrelated hosts |

Use GitHub Actions OIDC for AWS access. Restrict the trust policy to the exact repository and protected environment or branch. For the standard AWS audience, match `aud=sts.amazonaws.com` and the exact expected `sub` claim. Grant `id-token: write` only to the job that assumes the role. Use protected environments and approvals for promotion.

**Account guard.** The release operator supplies the approved 12-digit TEST account ID from the approved release record. Save the block as `check-aws-test.sh` outside any public web build. Use `source ./check-aws-test.sh` before AWS CLI tasks, including after changing roles. Place a reviewed copy alongside each task that sources it. It stops the task on an account mismatch. A second reviewer should also check the selected role, region and resource names. The guard alone cannot establish that an account is safe.

```bash
set -euo pipefail
: "${BIONS_TEST_ACCOUNT_ID:?Set the approved TEST account ID}"
[[ "$BIONS_TEST_ACCOUNT_ID" =~ ^[0-9]{12}$ ]] || exit 1
export AWS_REGION=ap-southeast-3
export AWS_PAGER=""
actual="$(aws sts get-caller-identity --query Account --output text)"
if [[ "$actual" != "$BIONS_TEST_ACCOUNT_ID" ]]; then
  echo "Wrong AWS account. Stopping." >&2
  exit 1
fi
aws sts get-caller-identity --query '[Account,Arn]' --output table
```

Keep the guard in a reviewed operations directory. On Windows, run these Bash examples in WSL or another approved Bash environment. A cloud command in this guide is an operator step. No infrastructure has been provisioned by this document.

### 9.3 Network and certificates

**VPC layout.** Use two Availability Zones. Create two public subnets for the internet-facing ALB, two private application subnets and two isolated database subnets. For example, reserve `10.40.0.0/16` only if it does not overlap existing networks. Put the first EC2 instance in one application subnet without a public IP. Keep the RDS DB subnet group in the isolated subnets. Enable DNS resolution.

| Security group | Inbound rule | Outbound destination |
| --- | --- | --- |
| `bions-test-alb` | TCP 443 only from the AWS-managed CloudFront origin-facing prefix list for the chosen address family | TCP 8443 to the app group, including health checks |
| `bions-test-app` | TCP 8443 only from the ALB group. No public 22, 3000 or scanner port. | Oracle TLS listener, approved endpoints, DNS, updates, mail and required monitoring destinations |
| `bions-test-db` | Only the configured Oracle TLS port from the app group and approved migration runner group | Restrict to documented database dependencies |
| `bions-test-endpoints` | TCP 443 from the app or approved runner groups | As required by the endpoint design |

Use an IPv4 ALB origin for the example. Restrict the ALB with the appropriate prefix list **and** the private header in section 9.8. Check the security-group rule quota for the managed prefix list. A prefix list identifies CloudFront traffic generally. It cannot identify your distribution by itself.

**Outbound access.** Public subnets route to an internet gateway. The private host needs a route for approved downloads and AWS APIs. Choose a controlled outbound path through NAT, or create the necessary VPC endpoints and private DNS. Private ECR pulls need the ECR API and Docker registry interface endpoints plus the S3 gateway endpoint when operating without internet egress. Include the regional STS endpoint for the account guard, Systems Manager, session messaging, Secrets Manager, CloudWatch Logs and other services actually used. Account for operating-system and scanner updates and email separately. Test Session Manager and an image pull before removing any temporary setup path. An endpoint for one service cannot replace all outbound connectivity.

**DNS and TLS.** Request the two public ACM certificates early and retain the DNS validation records. Use Route 53 aliases or equivalent DNS records in the authoritative zone.

| Connection | Name and certificate | Check |
| --- | --- | --- |
| Browser or phone to CloudFront | `trade-test.example.com`, ACM in `us-east-1` | Add as a distribution alternate domain. Point its DNS alias to CloudFront after origin controls are ready. |
| CloudFront to ALB | `origin-test.example.com`, ACM in the ALB region | Point this DNS alias to the ALB. Choose HTTPS only and use this hostname as the CloudFront origin. |
| ALB to EC2 | HTTPS on 8443 with a separately installed target certificate and protected key | ALB encrypts the connection but does not validate the target certificate. Restrict the target group and security groups. Monitor certificate rotation. |
| EC2 to Oracle | The actual RDS endpoint, TCPS listener and trusted RDS CA | Require server identity checks, including the endpoint name. Test certificate renewal. |

Avoid a DNS loop. The origin name resolves to the ALB, never to the site's CloudFront distribution. Neither client should call the origin name.

### 9.4 Oracle and email

**Validate Oracle before incurring infrastructure costs.** Keep the existing database technology. Amazon RDS for Oracle is the proposed managed option. If the team already has an approved Oracle database, first test private connectivity, TLS, driver support and latency. Keep one authoritative database.

Check what the candidate region offers. This read-only example queries the Standard Edition 2 container database option. It does not create an instance or establish compatibility.

```bash
source ./check-aws-test.sh
aws rds describe-orderable-db-instance-options \
  --region "$AWS_REGION" --engine oracle-se2-cdb \
  --license-model license-included \
  --query 'OrderableDBInstanceOptions[].{Class:DBInstanceClass,Version:EngineVersion,MultiAZ:MultiAZCapable}' \
  --output table
```

1. If no suitable rows appear, review region, edition, engine and licence with the database owner. AWS lists License Included for SE2. Bring Your Own License requires an eligible licence. Verify required SQL, Oracle features, character set, privileges, time zone and PDB service name before selecting a configuration.
2. Create a private **TEST** instance with public access disabled, encryption at rest, the DB subnet group and restrictive security groups. Set an explicit positive backup retention period and a maintenance window. Use a separate administrative account. For a disposable demo, a Single-AZ deployment has an outage risk. Review Multi-AZ, failover and cost before wider use.
3. Configure the compatible Oracle SSL option group and its dedicated TLS port. Confirm app connectivity using the RDS trust bundle, `TCPS`, the correct service name and the pinned node-oracledb Thin driver. Block the plain listener from the app path. RDS Oracle SSL and native network encryption cannot be enabled together on the same instance.
4. In a disposable schema, rehearse the generator and reviewed SQL changes. RDS restricts certain administrative operations. Test the complete schema, required triggers, reference data, exact money, idempotency and worker leases. Resolve any unsupported privilege or SQL feature before promotion.
5. Prepare the actual TEST schema once with the migration identity. Store the limited app credentials in Secrets Manager. Check access from both processes and run the data checks. Use synthetic data only. Document the backup and restore procedure in section 12.

**Email is a login dependency.** The project uses Nodemailer with SMTP. AWS lists an SES HTTPS API endpoint in Jakarta and currently lists no outbound SES SMTP endpoint there. An inbound mail endpoint cannot send a device verification code. Recheck the [SES regional endpoint table](https://docs.aws.amazon.com/general/latest/gr/ses.html) at provisioning.

| Option | What to do | Trade-off |
| --- | --- | --- |
| Private TEST mailbox | Deliver synthetic codes through a restricted test relay or Mailpit accessible only to authorised testers. Keep its UI and SMTP ports private. | Fastest closed demo. Does not prove external email delivery. |
| Stay in Jakarta | Introduce an SES API adapter using the AWS SDK and an appropriately scoped runtime role. Test delivery, retries, bounces and the email switch. | Requires an application change. The SMTP hostname setting alone cannot do this. |
| Keep the SMTP adapter | If cross-region email is approved, use an available sending endpoint such as `email-smtp.ap-southeast-1.amazonaws.com` in Singapore with that region's SES SMTP credentials and required STARTTLS on 587. | Preserves SMTP. Review the cross-region data path and egress. |

In the chosen SES region, verify the sending identity, configure domain authentication, check sandbox status and quotas, and use verified test recipients while required. Test a real synthetic login challenge, expiry and failed delivery. Keep codes out of logs and recordings. Do not disable verification because delivery failed.

### 9.5 EC2 and files

1. Launch a supported, patched Linux image in a private app subnet. Match the CPU architecture to the image built in section 9.6. Require IMDSv2, attach the limited instance profile and verify Session Manager. Use no public SSH rule. Install the approved Docker Engine, Compose v2, AWS CLI v2, NGINX and monitoring agent.
2. Use an encrypted root volume and a separate encrypted data volume. Mount the data volume by stable identifier at `/srv/bions-test/private-files`. Confirm ownership for the image's non-root UID. Block startup if the intended volume is missing. Keep snapshots and test reattachment in the same Availability Zone.
3. Store runtime secrets in Secrets Manager, for example under `/bions/test/api` and `/bions/test/worker`. An approved host startup service retrieves only its permitted values and securely renders the two restricted runtime files needed by Compose. Use owner-only permissions, disable shell tracing and avoid printing the full environment. This startup service must be implemented or supplied by the platform team.
4. Restore the files under `/run/bions-test/` at each boot before starting the services. Coordinate restart ordering with Docker. Validate the mount, secret availability and database target before accepting traffic. Recreate affected containers after secret rotation and verify the old credential is retired.
5. Keep host credentials out of the containers. With an instance profile, processes that can reach instance metadata may inherit host privileges. Block unnecessary container metadata access, verify it on the actual network and keep the Docker socket private. If the app itself needs AWS access, design and test that separate permission boundary.

**Where PDFs and uploads live.** Use S3 for the web build immediately. The reviewed backend reads from a shared local directory. Keep the API and worker on the same mounted EBS volume for the first TEST release. Setting `FILES_ROOT=s3://...` cannot convert filesystem calls into S3 operations.

For a later S3 migration, create a second private document bucket with Block Public Access, encryption, versioning and no web distribution access. Implement one shared backend storage adapter. Store untrusted objects under opaque quarantine keys, scan the exact version, and release only clean versions. Check ownership and `usable` on every read. Preserve the existing authorised download API. Test generation, scan failures, expiry, cleanup and restore before switching. Migrate with a manifest and checksums, reconcile every reference and keep the previous store read-only until rollback is safe.

#### Application settings

**Web build inputs** — Set these values in the web build environment. Parse booleans explicitly. In JavaScript, `Boolean("false")` evaluates to true.

```dotenv
VITE_API_BASE_URL=/api/v1
VITE_APP_ENV=TEST
VITE_ENABLE_AI=false
VITE_ENABLE_PUSH=false
```

**Mobile preview input** — Set this in the selected Expo preview environment before building the app.

```dotenv
EXPO_PUBLIC_API_URL=https://trade-test.example.com/api/v1
```

Treat `VITE_*` and `EXPO_PUBLIC_*` values as public. Reject a missing or unapproved API base at build time. Use distinct mobile identifiers and separate update channels for TEST and PAPER_PROD. A changed server environment file cannot change the URL inside an installed build.

**Private runtime values** — Verify names against the checked-out configuration parser. Use AWS Secrets Manager for private values. Never copy these into the previous two blocks.

| Input | TEST value or handling |
| --- | --- |
| `NODE_ENV`, `BIONS_ENV`, `TZ` | `production`, `TEST`, `UTC` |
| `HOST`, `PORT` | `0.0.0.0` and `3000` inside the API container. Publish only to host loopback. |
| `CORS_ORIGINS` | `https://trade-test.example.com` with no path or trailing slash. No wildcard. |
| `TRUST_PROXY` | Candidate `3` for the exact CloudFront, ALB and NGINX path in section 9.7. Verify using the real Express process. Avoid `true`. |
| `DB_USER`, `DB_PASSWORD`, `DB_CONNECT_STRING` | Restricted TEST identity and verified private connection. Configure pool limits, queue timeout and call timeout for both processes. |
| `JWT_SECRET_HEX`, `JWT_ISSUER`, `JWT_AUDIENCE` | Unique TEST values consistent across clients' API instances. Use the server's approved signing-key requirements. |
| `FILES_ROOT`, `UPLOADS_ENABLED`, `PUSH_ENABLED` | `/var/lib/bions/files`, `false` and `false` for the initial smoke test. Enable uploads only after scanner validation. |
| Mail, scanner and other adapters | Set the release-specific switches, verified TLS and credentials. Confirm actual delivery. Do not invent configuration names or enable a stub. |

### 9.6 Build and ECR

Use a clean, trusted CI runner. These examples assume Bash and the project script names. Set the web inputs from section 9.5 before building. Test the exact image intended for deployment. The image build context and `NODE_IMAGE` argument below follow the backend guide's Dockerfile example. Adjust them if the selected Dockerfile differs. Check that it takes the specification from **`backend/docs/openapi.yaml`** and includes runtime fonts, templates and the schema manifest.

```bash
set -eu
commit="$(git rev-parse HEAD)"
(
  cd backend
  npm ci
  npm run lint
  npm run check:openapi
  npm run test:unit
  npm run test:api
)
(
  cd frontend
  npm ci
  npm run lint
  npm run test:run
  npm run build
  test -s dist/index.html
)
: "${NODE_IMAGE:?Set the tested Node image including its digest}"
docker build --file backend/Dockerfile \
  --build-arg NODE_IMAGE="$NODE_IMAGE" \
  --tag "bions-backend:$commit" .
```

Exclude private files, `.env` files, wallets, uploads and Git history from the Docker context. Scan the repository and final image for secrets, then scan dependencies and operating-system packages for known vulnerabilities. Run the image as a non-root user. Archive the web build with its checksum. Follow the ECR steps below to publish the reviewed image and record its immutable `@sha256:…` reference. A local tag alone cannot identify the deployed bytes.

After publishing the candidate image, run the following in an **isolated CI TEST job** with a disposable schema, the scanner available, and the Bruno collection pointed at the candidate API image. Verify that the integration fixtures and contract run cannot interfere with each other. Use separate fresh schemas or reset only disposable test fixtures as documented.

```bash
set -eu
cd backend
export INTEGRATION_REQUIRED=true
npm run test:integration
npm run test:contract
npm run check:data
```

Record which suites actually ran. Use a protected runner for integration credentials. Never attach private credentials to code from an untrusted pull request.

#### Publish the reviewed image to ECR

Create a private `bions-test-backend` repository with immutable release tags, scanning and lifecycle rules that retain approved rollback images. Match the builder architecture to the EC2 instance. Set `RELEASE_ID` to a unique reviewed tag, such as the full commit plus a build number. Running this block pushes an image to the approved TEST repository. Run it in the same clean build workspace as the earlier Docker build.

```bash
source ./check-aws-test.sh
: "${RELEASE_ID:?Set a unique approved release tag}"
repo=bions-test-backend
registry="${BIONS_TEST_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
commit="$(git rev-parse HEAD)"
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$registry"
docker tag "bions-backend:$commit" "$registry/$repo:$RELEASE_ID"
docker push "$registry/$repo:$RELEASE_ID"
digest="$(aws ecr describe-images --repository-name "$repo" \
  --image-ids imageTag="$RELEASE_ID" \
  --query 'imageDetails[0].imageDigest' --output text)"
[[ "$digest" =~ ^sha256:[a-f0-9]{64}$ ]] || exit 1
printf 'Candidate image: %s/%s@%s\n' "$registry" "$repo" "$digest"
docker logout "$registry"
```

Check the completed scan and run the contract tests against the candidate digest. Retain the approved reference in the release record. A successful push by itself is insufficient. The EC2 host pulls by digest using its own instance profile. Use a Docker credential helper or a private ephemeral Docker configuration and clear it on exit, including after failures. Never send the build role's login token to the host.

### 9.7 Start the services

#### API and worker on one EC2 instance

Use this `compose.test.yaml` on the private host. It assumes a single backend image with `src/server.js` and `src/worker.js` under its working directory. Check the real image entry point, installed TLS trust material, writable paths and runtime UID first. Oracle, mail, NGINX and the optional scanner run outside this Compose example.

```yaml
x-runtime: &runtime
  image: "${BIONS_IMAGE:?Supply the approved ECR digest}"
  entrypoint: ["node"]
  restart: "on-failure:5"
  init: true
  stop_grace_period: 45s
  security_opt:
    - "no-new-privileges:true"
  cap_drop: ["ALL"]
  environment:
    NODE_ENV: production
    BIONS_ENV: TEST
    TZ: UTC
    FILES_ROOT: /var/lib/bions/files
  volumes:
    - type: bind
      source: /srv/bions-test/private-files
      target: /var/lib/bions/files
      bind:
        create_host_path: false

services:
  api:
    <<: *runtime
    env_file: /run/bions-test/api.env
    command: ["src/server.js"]
    ports:
      - "127.0.0.1:3000:3000"
  worker:
    <<: *runtime
    env_file: /run/bions-test/worker.env
    command: ["src/worker.js"]
```

Set the shutdown grace period above the measured drain time. Use a host supervisor such as systemd to start the selected release after mounts, Docker and secrets are available on each reboot. Verify the boot path in TEST. The Compose retry limit alone does not provide boot orchestration or recovery after persistent failure.

**First deployment only.** Run from the approved deployment directory on EC2. Set `BIONS_IMAGE` to the approved full digest reference. The bootstrap service must also set this value after reboot. Use a terminal without command tracing and the host instance role. The script checks the mount point. Also verify the volume ID and filesystem UUID against the release record.

```bash
source ./check-aws-test.sh
: "${BIONS_IMAGE:?Set the approved full ECR digest reference}"
registry="${BIONS_TEST_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
prefix="$registry/bions-test-backend@"
[[ "$BIONS_IMAGE" == "$prefix"* ]] || exit 1
digest="${BIONS_IMAGE#"$prefix"}"
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
export BIONS_IMAGE
mountpoint -q /srv/bions-test/private-files
test -s /run/bions-test/api.env
test -s /run/bions-test/worker.env
compose=(docker compose -p bions-test -f compose.test.yaml)
"${compose[@]}" config --quiet
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$registry"
"${compose[@]}" pull
docker logout "$registry"
"${compose[@]}" up -d api
curl -fsS --retry 8 --retry-connrefused --retry-delay 3 \
  http://127.0.0.1:3000/health/ready
"${compose[@]}" up -d worker
"${compose[@]}" ps
```

Verify that the worker advances a job and that the API can read a file it produces. Do not send traffic to this host until the security controls are active. For subsequent releases, drain in-flight work and follow section 11. Never print expanded Compose configuration into a CI report.

#### Encrypted ALB target

Use NGINX on the host solely to terminate the private target TLS connection. It does not serve React. The following is an example `server` block inside the NGINX `http` configuration. Replace the site name and certificate paths. Install the target certificate chain and restricted private key separately. Configure a redaction and retention policy for error logs. The sample disables raw access logs because paths can contain receipt keys. Keep safe application-level request metrics.

```nginx
server {
    listen 8443 ssl default_server;
    server_name _;
    ssl_certificate     /etc/bions/tls/target-chain.pem;
    ssl_certificate_key /etc/bions/tls/target-key.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    access_log off;
    client_max_body_size 10m;

    location = /health/ready {
        proxy_pass http://127.0.0.1:3000;
    }

    location ^~ /api/v1/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host trade-test.example.com;
        proxy_set_header X-Forwarded-Host trade-test.example.com;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Forwarded "";
        proxy_set_header X-Bions-Origin "";
        proxy_set_header Connection "";
        proxy_next_upstream off;
    }

    location / { return 404; }
}
```

1. Match the request-size setting to actual upload limits and keep lower per-operation limits in Express. Prevent sensitive request bodies from being written to unprotected temporary storage. Validate with `sudo nginx -t`, then start or reload the service. Do not enable a second public listener.
2. Create an **instance** target group using HTTPS on port 8443. Register only the private EC2 instance. Use HTTPS `GET /health/ready` with success code 200. Confirm the endpoint accepts the ALB health-check host header and discloses no credentials or schema. Keep `/health`, `/docs` and metrics out of public listener rules.
3. Create the internet-facing ALB across the two public subnets. Attach only the restricted ALB security group and the regional ACM certificate to the HTTPS 443 listener. The default action is a fixed **403**. Configure the forwarding rule in section 9.8. Verify the target becomes healthy after the forwarding rule is associated with the target group. If all registered targets are unhealthy, ALB can still route to them. Express must refuse unsafe operations independently.
4. Keep ALB `X-Forwarded-For` in append mode. In this exact topology CloudFront appends the viewer address, the ALB appends the CloudFront address and NGINX appends the ALB address. Express sees its immediate local proxy. Validate `TRUST_PROXY=3` against observed addresses and the deployed parser. Reject shorter routes and never trust the leftmost arbitrary value. Recheck rate limits if adding a proxy or changing the header configuration.

### 9.8 CloudFront and S3

**Safe setup order** — Start with an empty bucket and the ALB default-deny response. Attach the TEST web ACL before enabling API forwarding or uploading any files. Check the distribution domain as well as the custom site name. Delaying the Route 53 alias alone does not restrict the distribution URL.

#### Private web origin

1. Create a dedicated, globally unique S3 bucket for this TEST web build. Use the chosen region, Bucket owner enforced, all four Block Public Access settings, default encryption and versioning. Keep static website hosting disabled. Keep backups, customer documents and deployment secrets elsewhere.
2. Create a CloudFront distribution with the regular S3 REST endpoint as the default origin. Select Origin Access Control (OAC), sign requests **always**, and use `index.html` as the default root object. Do not forward user cookies, query strings or browser credentials to S3.
3. Record the distribution ID. Add a read-only bucket-policy statement restricted to this distribution. Replace the placeholders below. Review existing policies and merge the statement through your infrastructure workflow. If using a customer-managed KMS key, also grant the distribution the required key access under the same scope.
4. Return `403` or `404` for missing assets. Do not configure a distribution-wide error mapping to `index.html`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadWebObjectsFromThisDistributionOnly",
      "Effect": "Allow",
      "Principal": { "Service": "cloudfront.amazonaws.com" },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::REPLACE_WEB_BUCKET/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::REPLACE_ACCOUNT_ID:distribution/REPLACE_DISTRIBUTION_ID"
        }
      }
    }
  ]
}
```

#### Protected API origin

- Add `origin-test.example.com` as a custom CloudFront origin, with HTTPS only on port 443 and **no origin path**. The API path already contains `/api/v1`. Match the ALB certificate to this DNS name.
- Configure a private origin header such as `X-Bions-Origin` with a fresh, high-entropy value. On the ALB, forward only when the **host**, **path** (`/api/v1/*`) and **header** match. The listener must deny all other traffic. CloudFront must replace any viewer value. NGINX removes the origin marker before Express. This is an origin restriction. Each user still needs normal API authorisation.
- Keep the header value out of client builds, logs, repository files and screenshots. Restrict read access to distribution configuration, listener rules and infrastructure state. For rotation, temporarily accept both values at the ALB, publish the new CloudFront configuration, wait for deployment, verify access and remove the old value.
- Apply a CloudFront-scope AWS WAF web ACL, the rule set that filters requests to the site. Manage it through the global CloudFront option in `us-east-1`. For TEST, deny requests outside the approved tester IPv4 and IPv6 ranges, including the default distribution hostname. Use a controlled VPN exit for changing mobile addresses. Ensure allowed testers still pass through security and rate rules. Test the order of terminating rules. Do not rely on an obscure URL.
- Check managed rules with the intended requests before enabling blocking. WAF inspects only part of a large request. Define oversize handling for upload routes and keep server-side limits and scanning. Restrict log samples, cookies, sensitive headers, URLs and query fields at every layer.

#### Behaviour order

| Path pattern | Origin and allowed methods | Caching and forwarding |
| --- | --- | --- |
| `/api/*` and exact `/api` as separate behaviours | ALB. HTTPS only. Allow GET, HEAD, OPTIONS, PUT, POST, PATCH and DELETE. Express still checks each route. | Managed `CachingDisabled` and `AllViewerExceptHostHeader`. Preserve bearer authorisation, Origin, cookies, content type, idempotency and all query parameters. The origin Host becomes the ALB origin name. |
| `/assets/*` | S3 with OAC. GET and HEAD. | Cache fingerprinted public assets only. Use long immutable lifetimes only for content-addressed names. No viewer credentials. |
| Default `*` | S3 with OAC. GET and HEAD. | Use `CachingDisabled` for HTML and other unversioned files in this first release. Attach the navigation function below only here. |

Require HTTPS for API calls from the outset. Redirect browser HTTP navigation to HTTPS. Keep API response headers, including `Set-Cookie`, `Retry-After` and `X-Request-Id`, intact. Set `Cache-Control: no-store` in Express for private responses. Confirm there is no cached error, shared cookie or HTML success for a failed API call. Apply a response headers policy to the web behaviours with a tested Content Security Policy, anti-framing controls, no MIME sniffing and a restrictive referrer policy. Do not add wildcard CORS.

**Nested React routes.** The following CloudFront Function uses the routes proposed in frontend guide section 6. Compare them with the actual browser router. Publish the function and associate its LIVE version with **viewer request** on the default web behaviour only. It rewrites recognised page requests. It leaves actual API paths and files alone.

```js
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (request.method !== 'GET' && request.method !== 'HEAD') return request;
  var publicPage = /^\/(?:login|register|verify-device|onboarding)?\/?$/.test(uri);
  var workspace = /^\/(?:app|staff)(?:\/|$)/.test(uri);
  var fileLike = /\/[^/]*\.[^/]+$/.test(uri);
  if ((publicPage || workspace) && !fileLike) request.uri = '/index.html';
  return request;
}
```

The function only serves a static application shell. Express checks authentication and permissions on every protected request. Test `/app/orders/1001`, `/login`, an unknown API path, a missing asset and a real receipt lookup. A request for `/api/v1/requests/{key}?operation=PLACE_ORDER` must reach the API with the original query.

**Read-only infrastructure check.** Use the approved operator role. Verify the IDs against the release record before running. Inspect only the requested fields, since the full distribution configuration can contain the private origin header.

```bash
source ./check-aws-test.sh
: "${BIONS_DISTRIBUTION_ID:?Set the TEST distribution ID}"
: "${BIONS_TARGET_GROUP_ARN:?Set the TEST target group ARN}"
aws cloudfront get-distribution --id "$BIONS_DISTRIBUTION_ID" \
  --query 'Distribution.{State:Status,Enabled:DistributionConfig.Enabled,WebACL:DistributionConfig.WebACLId}' \
  --output table
aws elbv2 describe-target-health --target-group-arn "$BIONS_TARGET_GROUP_ARN" \
  --query 'TargetHealthDescriptions[].{Instance:Target.Id,State:TargetHealth.State,Reason:TargetHealth.Reason}' \
  --output table
```

Proceed only when the expected TEST distribution is enabled and deployed, the correct web ACL is present and the intended instance is healthy. Continue with real login, API and worker checks after publishing.

### 9.9 Publish React

Confirm the TEST web publisher role, the approved bucket and the directory containing the reviewed `frontend/dist`. Inspect the build for secrets, unintended source maps, fixtures and unexpected symlinks. Treat `assets/` as immutable only if **every** name inside it is fingerprinted. Keep stable filenames outside that directory and review their rollback needs.

**Order matters.** Upload assets first, then stable files, then `index.html`. Keep older assets available for open tabs and rollback. The following Bash example requires an existing, versioned TEST bucket with all four public access protections enabled. Confirm the actual bucket name against the release record and limit IAM writes to that single bucket. It never deletes old objects. Save the previous and current index version IDs with the release.

```bash
source ./check-aws-test.sh
: "${BIONS_TEST_WEB_BUCKET:?Set the approved TEST web bucket}"
bucket="$BIONS_TEST_WEB_BUCKET"
test -s frontend/dist/index.html
test -d frontend/dist/assets
owner=(--expected-bucket-owner "$BIONS_TEST_ACCOUNT_ID")
aws s3api head-bucket --bucket "$bucket" "${owner[@]}"
status="$(aws s3api get-bucket-versioning --bucket "$bucket" \
  "${owner[@]}" --query Status --output text)"
[[ "$status" == Enabled ]] || exit 1
aws s3api get-public-access-block --bucket "$bucket" \
  "${owner[@]}" --output json | python3 -c '
import json, sys
flags = json.load(sys.stdin)["PublicAccessBlockConfiguration"]
required = ("BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets")
if not all(flags.get(k) is True for k in required):
    sys.exit("Stop. All four bucket public access blocks must be enabled.")
'

aws s3 cp frontend/dist/assets/ "s3://$bucket/assets/" --recursive \
  --no-follow-symlinks --cache-control 'public,max-age=31536000,immutable'
aws s3 cp frontend/dist/ "s3://$bucket/" --recursive \
  --no-follow-symlinks --exclude 'assets/*' --exclude 'index.html' \
  --cache-control 'no-cache'
aws s3api put-object --bucket "$bucket" --key index.html \
  "${owner[@]}" --body frontend/dist/index.html \
  --content-type 'text/html; charset=utf-8' --cache-control 'no-cache' \
  --query VersionId --output text
```

Constrain the publishing role to this exact bucket. Save the release manifest, including the object versions of any stable files, outside the site. Check that the distribution and WAF policy have finished deploying, then create the public site DNS alias. Verify the URL through the approved tester network. With uncached HTML and new fingerprinted assets, routine updates should not require broad invalidations. If a previous policy cached a stale object, invalidate only the affected paths and verify the response again.

### 9.10 Mobile preview

Use the existing Expo project if the team uses Expo. The mobile guide defines a `preview` profile with internal distribution and an Android APK. Confirm project ownership, app identifiers, signing access, environment and build profile. Restrict internal build links to authorised testers and disable unauthenticated access. Protect signing and update credentials separately.

```bash
set -eu
cd mobile
npm ci
npx expo install --check
npx expo-doctor
npm run test:jest
```

After review, the approved build operator can run the following from `mobile/` using the team's pinned EAS CLI. Each command starts a remote build and may consume quota. Use only the platforms in scope.

```bash
set -eu
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform ios --profile preview
```

Install the Android APK on a physical phone. For iOS use the approved provisioning and registered test devices or a separate TestFlight workflow. Cold-start with Metro stopped, verify the API hostname, sign in and run section 10. Record the build IDs. A web preview or JavaScript export cannot verify native storage or release signing.

For later store distribution, use the approved production profile and signing process. Use an Android App Bundle for the Play track and the corresponding signed iOS build for Apple distribution. Review permissions, privacy disclosures, update compatibility and staged rollout before submission. The classroom demo requires no public store release.

## 10. Acceptance tests

Run the high-risk scenarios in isolated TEST using synthetic accounts and approved test controls. Use server-side assertions as well as screenshots. Never enable a public failure-injection route.

| ID | Owner | Exercise | Pass condition |
| --- | --- | --- | --- |
| S01 | Release | Match the repository, image, web build, phone build and target database. | All point to the approved TEST environment. No lab fallback or secret is present in a client bundle. |
| S02 | Web | Open a nested route, a missing static asset and an unknown API route. Check TLS, headers, cookie flags and cache behaviour. | The UI loads over HTTPS. Errors stay errors. Private replies are never cached. |
| S03 | Identity | Test a new device, wrong or expired code and successful sign-in. Check an unauthorised browser origin in the automated auth suite. | No private screen before verification. The unapproved cookie request is denied. |
| S04 | Web and mobile | Refresh two tabs, log out during refresh, revoke the phone and restart it. | No duplicate refresh race, resurrected login or leaked cached screen. Server revocation takes effect. |
| S05 | Backend | Use two synthetic customer fixtures and a staff role fixture in automated integration tests. Check order, receipt, document, account, support and role boundaries. | Only the owner or explicitly authorised staff member can read or change the permitted data. Denials change no state. |
| S06 | Both clients | Place one reviewed BUY on the phone, then refresh Orders in the browser. | Same account, run and order ID. At the same version, state, holds, fills and remaining shares agree. |
| S07 | Backend and QA | Trigger two rapid confirmations in a UI test. Exercise identical and changed payloads with the same key in the integration suite. | One order and one hold for the same intent. A conflicting payload is rejected. |
| S08 | Integration | Let TEST commit an order and suppress the reply in a controlled test harness. Test a missing receipt followed by completion. | Clients show uncertainty, recover the original result and create no second order. Record D04 separately. |
| S09 | Database | Exercise uncertain Oracle commit handling in an isolated, approved database test. | Both committed and uncommitted outcomes reconcile correctly. Preserve evidence or keep D04 open. |
| S10 | Trading | Simulate a 400-share fill from 1,000 shares, cancel the remaining 600 and process settlement. | Prior fill and fees survive. Holds release correctly. Settlement occurs once. Data checks pass. |
| S11 | Worker | Stop and restart a disposable TEST worker during a controlled job. | Monitoring identifies stalled progress. Processing resumes with no duplicate business effect. |
| S12 | Files | Check permitted, blocked and scanner-unavailable fixtures. Test access from another synthetic user. | Only clean, usable, authorised content is available. Failed scans never grant access. |
| S13 | Privacy | Inspect logs, crash events, screenshots, backgrounding, logout and account switching. | No password, token, code, private screen, full receipt key or prior user's data is exposed. |
| S14 | Reliability | Exercise rate limits, a stale quote, an API outage and unavailable Firebase. | No new trade on stale data, retry storm, fabricated success or fallback to mock data. |
| S15 | Release | Test the previous supported phone build against the candidate API and rehearse a compatible rollback. | Both builds can read safely. Existing requests remain recoverable. |
| S16 | Operations | Restore database and private files in an isolated network. | Reconciliation, owner checks and document links pass. Record recovery time and data-loss window. |

### AWS release checks

Run the S checks above and the applicable AWS and fixture checks below against the exact resources in the release record. Use a disposable TEST dataset and controlled failure tests. Keep payment, broker and live-market services disconnected.

| ID | Check | Expected result |
| --- | --- | --- |
| AWS01 | Verify account, caller role, region, resource tags, secrets and database identity. | The signed release manifest and all service targets agree. TEST roles cannot target PAPER_PROD. |
| AWS02 | Review both website and origin DNS records, certificate coverage and renewals. Check the WAF policy from approved and unapproved test networks. | Only authorised testers reach the demo, including through the default distribution name. The origin is restricted to the intended CloudFront path. |
| AWS03 | Review S3 public access settings and the OAC policy. Compare a direct unsigned request for a known web object with its authorised CloudFront request. | Direct read is denied. CloudFront serves the correct build. No customer object is present. |
| AWS04 | Refresh `/app/orders/1001`. Request a missing asset and an unknown API route with the TEST harness. | The route loads the React shell. A missing asset fails. The API returns a failure status without serving the SPA. |
| AWS05 | Use two synthetic identities with the same private API URL, repeat a login refresh and check a receipt using its operation query. | No shared cache hit, cross-user data or cookie. Authorisation, cookies, operation and idempotency survive the proxy path. |
| AWS06 | Review target health, API scheme, effective source address and native/Wi-Fi access. Verify the effective rate limit with an approved test. | The correct client is recognised. Only the ALB reaches 8443. Port 3000 is local to the host. |
| AWS07 | Reboot the test instance during a planned window. Verify the EBS volume, runtime settings, images, NGINX, worker and background jobs. | The host waits for the correct volume and secret files. No new empty file store, duplicate job or stranded hold appears. |
| AWS08 | Issue a new-device challenge through the selected mail path. Test a delivery failure and a scanner outage. | A permitted tester can sign in. An unavailable dependency does not bypass identity or file checks. |
| AWS09 | Restore the RDS database and related files to isolated targets. Restore the previous web version and API digest in a rehearsal. | Recovery targets are met. Receipt, ledger, file and permission checks pass before traffic resumes. |
| AWS10 | Review alert receipt, storage retention and permissions on diagnostic evidence. | The operator receives a test alarm. No credential, full receipt path or private payload appears in shared evidence. |

**First five minutes of the demo** — Log in on web, complete the mobile verification, open the same synthetic account and run, submit one reviewed order on mobile, then refresh Orders on web. Compare the order ID, state and version. Show the worker advancing the order. Keep a separate controlled recording for network failure and recovery.

### Fixture release checks

The following checks apply to the approved data workflow. Use the isolated lab or the documented TEST setup for each case. Never import fixtures into PAPER_PROD.

| ID | Exercise | Required evidence |
| --- | --- | --- |
| F01 | Generate a fresh market list and validate twice at the same clock. | The approved two symbols, exact strings, schema version, count and repeatable digest agree. |
| F02 | Check malformed prices, unknown fields, expiry, duplicate symbols and wrong source. | Validation stops before any write. Record the safe reason and unchanged destination count. |
| F03 | Plan, create, re-read, replay the identical version, then change a price under the same version. | One immutable document, matching readback, unchanged replay and a blocked conflict. |
| F04 | Check the wrong target and missing approval. Exercise client rules in the emulator and check the hosted reader role if used. | No write on a mismatch. Anonymous and signed-in app clients are denied. A hosted exporter can read only its assigned scope and cannot publish. |
| F05 | Re-export an approved version and compare it with the manifest. Check both labelled previews. | Digest, row count, currency strings and order match. No customer or session fields. |
| F06 | Provision the corresponding scenario through isolated TEST setup. Repeat provisioning with the same scenario reference. | Correct alias bindings. No duplicate account, initial allocation or hold. Data checks pass. |
| F07 | Run with Firebase unavailable, then simulate an unavailable Express API. | The real build has no Firebase dependency. A failed API cannot produce mock balances or a queued trade. |
| F08 | Retire a dataset and exercise the documented recovery procedure. | Old fixture selection is disabled, temporary exports are removed, outstanding API requests remain recoverable and cleanup is recorded. |

## 11. Release and promotion

### Continuous integration and delivery

1. **Pull request.** Require review, a committed lockfile, lint, secret scanning, unit tests, API tests, contract validation and client tests. Review permissions on workflows and pin third-party actions to reviewed commit SHAs.
2. **Trusted integration job.** Run the isolated Oracle, scanner, contract, worker and data tests. Keep deployment permissions away from untrusted code. Publish redacted results and record explicit skip counts.
3. **Package.** Produce an image digest, dependency inventory, web checksum, schema change record and mobile build IDs. Check for exposed secrets and vulnerable packages in the finished artifacts. Assign each material finding a disposition and owner.
4. **TEST.** Apply compatible database additions first. Deploy the API, worker, web and mobile in that order. Keep the previous compatible artifacts available. Validate old and new mobile versions. Complete the applicable S01–S16, AWS01–AWS10 and F01–F08 checks.
5. **Review.** Have a second authorised reviewer inspect the evidence and open risks. Serialize releases to each environment. Keep deployment credentials separate from development and build credentials.
6. **PAPER_PROD.** Promote the tested backend digest. When public build settings differ, build the production web and native variants from the same reviewed commits, identify their new checksums and retest the actual candidates. Roll out gradually. Remove old schema objects only after old processes and supported clients no longer need them.

### Moving beyond one EC2 instance

A single TEST host requires a planned maintenance window during upgrades. Disable affected submissions, drain requests and worker claims, and keep the previous compatible release ready. Do not treat a second instance as a drop-in fix for local files.

For wider availability, use at least two private API instances in separate Availability Zones behind the ALB. Move document storage first, then verify shared quotas, independent worker scheduling, database pool limits during overlap, and safe termination of old processes. Keep an explicit worker deployment with monitored claims. Rehearse instance replacement, database failover and a release using the previous mobile app. Select the final capacity from measured load and recovery objectives.

### Decide what can be released

| Milestone | Minimum evidence | Stop when |
| --- | --- | --- |
| CP3 web demo | React repository and README, prototype comparison, real login and REST calls, main workflow tests, accessible demo URL and redacted screenshots or recording | The core flow is mocked, the worker is stalled, private data leaks or a submission can be duplicated. |
| Internal mobile demo | Signed installable preview, device/OS record, same-user order comparison, lost-reply check and logout test | The build depends on Metro, points to the wrong environment or cannot protect and revoke a session. |
| Wider paper release | Applicable checks pass, including D04 evidence. Approved hosting, privacy, retention, stronger staff access, tested support/recovery, backup restoration and incident coverage. | A material access, secret, ledger, recovery or release-integrity risk remains unresolved. |

A controlled demo can record a limitation outside its agreed scope, such as an untested iOS build or disabled optional feature. Label it clearly. Do not describe a partial demo as production readiness. These are proposed project gates. Obtain a separate privacy and legal review for any use of real customer identities.

## 12. Operations and recovery

### Know what to monitor

| Signal | Initial response |
| --- | --- |
| Liveness and readiness | A live process can still have an unavailable database. Remove unready instances from traffic. Check schema, connectivity and pool pressure before restarting repeatedly. |
| Worker progress | Alert on an overdue heartbeat, oldest pending item, missed settlement, expired job lease or repeated failure. Check the job’s last successful run and the age of its oldest pending item. |
| Trading integrity | Treat an unbalanced journal, duplicate hold, unexplained negative availability or a duplicate settlement as an immediate incident. |
| Authentication | Review unusual login failures, refresh reuse, staff role changes, repeated code requests and session revocations. Preserve request references without secret values. |
| Dependencies | Watch file-scan age, document failures, mail delivery, disk capacity, certificate expiry and backup freshness. Disable the affected feature when its security checks cannot run. |

Measure normal latency, task frequency and volume in TEST. Set alert thresholds, coverage hours and escalation contacts before promotion. A request ID connects a client error to a safe server record. An idempotency key identifies a business intent. Avoid logging the latter as a correlation ID.

### AWS monitoring and recovery

| Source | What to configure | Response |
| --- | --- | --- |
| CloudFront and WAF | Site error rate, origin latency, blocked requests, approved redaction and log retention | Compare edge errors with ALB responses. Check the tester's network and WAF rule before changing application credentials. |
| ALB | Target health, response time, load-balancer errors and target errors | Check the listener rule, certificate, target TLS port, readiness and the deployed version. |
| EC2 and CloudWatch agent | EC2 status checks, CPU, memory, EBS space and mount, NGINX, API restart count and last successful worker cycle | A missing worker heartbeat must alert even when the API remains healthy. |
| RDS for Oracle | Connections, free storage, latency, backup freshness and database events | Review pool pressure, schema compatibility, performance and the recoverable time window. |
| Business events | Redacted request counts, uncertain outcomes, inconsistent holds, failed jobs, pending settlements and failed email or file scans | Page the assigned operator for integrity failures. Include environment, release and safe request reference. |
| CloudTrail and cost controls | Management events, targeted S3 data events where justified, IAM changes, KMS access and budget notifications | Keep a protected audit trail. Review access and unexplained spend. Some events and log destinations add cost. |

Route CloudWatch alarms to an approved notification channel such as SNS. Confirm subscriptions and exercise the entire delivery path. The app must emit its own worker heartbeat and business metrics. Treat missing heartbeat data as a possible failure. Avoid identity-specific labels and high-cardinality metrics.

**Protect request paths.** API URLs can contain receipt keys. Review field selection for CloudFront, WAF, ALB, NGINX and application diagnostics before enabling logs. Disable cookie logging, exclude private request fields where possible and limit access to raw infrastructure logs when a service cannot redact them. Never copy raw HTTP traces into a shared release report.

**AWS recovery sequence**

1. Freeze affected new writes and preserve evidence. Name the incident owner and record the UTC recovery point. Keep unrelated services available where safe.
2. For a database recovery, restore RDS to a **new isolated instance**. Review its parameter and option groups, subnet group, security groups, encryption key, TLS, service name and endpoint. Keep all workers and outgoing messages stopped.
3. Restore a corresponding encrypted EBS snapshot into the recovery instance's Availability Zone, or restore matching S3 versions if using the new adapter. EBS and RDS backups taken separately need reconciliation. Check statements, file metadata and hashes against Oracle.
4. Reconcile orders, fills, holds, cash and journals. Address writes after the selected recovery point. Invalidate any sessions that could have been restored after prior revocation. Verify the outbox cannot resend already delivered messages.
5. Update the approved connection settings, restart controlled readers, then activate one worker and verify progress. Resume writes only after checking consistency. Measure recovery time and data loss. Preserve the former system in isolation for the incident review.

### After a short classroom demo

- Confirm who needs the URL and for how long. Keep the agreed grading window open. Export redacted evidence and preserve the release manifest.
- At the approved end date, revoke tester access and stop new submissions. Drain or account for pending work. Retain the backup and audit records required by the chosen policy.
- Review running instances, RDS, snapshots, EBS, ALB, NAT, interface endpoints, public IP addresses, WAF, logs, S3 object versions and ECR images. Stopping one EC2 instance does not remove the other services.
- Use the reviewed infrastructure plan to retire only approved TEST resources. Verify tags, backup obligations and dependencies before any deletion. Check billing again after decommissioning.

### Respond to an incident

1. Record time in UTC, environment, operator, release IDs and the user-visible symptom. Preserve redacted evidence. Consult the release's `docs/runbooks/incident.md` if present.
2. Contain only the affected activity. The documented `ORDER_SUBMISSION` switch blocks new orders while cancellation, matching and settlement continue. `SIMULATED_TRANSFERS`, `UPLOADS` and `COMMUNITY_POSTING` are separate. If matching itself is unsafe, escalate for a separate controlled pause.
3. An authorised operator records the reason and incident reference. For credential exposure, revoke credentials and affected sessions, rotate secrets, verify the old credentials are unusable and inspect access history. Involve the designated privacy and security owners when data may have been exposed.
4. Compare receipts, orders, holds, fills, journals, outbox work and settlement. Preserve uncertain outcomes for investigation. Never manually mark an order successful or edit a posted journal to clear an alert.
5. Repair or roll back, rerun affected tests, check data consistency and review monitoring. Reopen the capability deliberately. Record impact, recovery time, remaining work, owner and deadline.

### Roll back without losing a trade

| Failure | Recovery action | Verify before reopening |
| --- | --- | --- |
| Web regression | Republish the approved prior S3 object versions, assets first and HTML last. Check the CloudFront Function and policy revisions. Preserve old hashed assets and recovery references. | Refresh a nested page, restore the session and read an existing order. |
| API or worker regression | Pause affected writes. Drain or safely stop job claims. Pull the previous compatible ECR digest for API and worker. Use current valid secrets. Verify ALB health and the private file mount. | Readiness, worker progress, receipt reconciliation and data checks pass. |
| Mobile regression | Halt rollout and disable the unsafe action server-side. Keep compatibility for installed builds and release a corrected signed version. | Old and new clients can still sign out and check pending requests. |
| Incompatible schema | Stop promotion. Use an approved forward repair if the previous code cannot read the new schema. | Check constraints, triggers, data and both process versions before reopening. |
| Data loss or corruption | Invoke the approved database recovery plan. Restore to an isolated target first. Account for writes after the restore point before switching traffic. | Validate the ledger, files, sessions and outbox. Prevent replay of old notifications or revoked sessions. |

### Quick troubleshooting

| Symptom | First check | Safe next step |
| --- | --- | --- |
| S3 returns 403 through CloudFront | Check the REST origin, OAC signing, bucket policy distribution ARN, deployed key and any KMS permissions. | Repair the specific policy or missing object. Keep public access blocked. |
| CloudFront returns 502 or 504 | Check the ALB origin name, regional TLS certificate, SG path, target health, timeouts and worker-independent API readiness. | Fix the failed hop. Check the original receipt before any further trade. |
| API always returns 403 | Identify whether WAF, the ALB listener or Express produced the response. | Check allowed tester addresses, forwarded origin marker and current permissions. Do not open the origin to all traffic. |
| Login works but refresh returns `403 ORIGIN_NOT_ALLOWED` | Compare the final browser origin with `CORS_ORIGINS`. Check cookie path, Secure and proxy scheme. | Fix the exact origin or HTTPS setup. Keep cookie protections enabled. |
| An API call returns HTML | Look at the response type and the gateway route that handled the call. | Check CloudFront behaviour order, default-only SPA rewrite and the NGINX path. Remove any global error response mapped to HTML. Reconcile any uncertain write. |
| The phone cannot connect but the browser works | Check the URL baked into the installed build, device DNS, certificate trust and VPN reachability. | Correct the preview configuration and build again. |
| Orders stay pending | Check worker heartbeat, the trading calendar, quote freshness and service switches. | Reconcile the original order. Avoid creating another one. |
| Uploaded files always fail | Check scanner connectivity, worker scan jobs and the shared private directory. | Keep downloads blocked until a clean usable result is available. |

**Recovery rehearsal** — The service owner sets a recovery time objective, or maximum acceptable outage, and a recovery point objective, or maximum acceptable data loss. Back up Oracle and the related private files with encryption and separate access controls. Restore them together in an isolated environment with outbound email, pushes and worker execution disabled. Validate the data, then test selected jobs under controlled conditions. Compare measured results with both objectives and repeat after material storage or schema changes.

## 13. Release record

Copy this section into each release ticket. Use evidence links with appropriate permissions. Do not attach credentials or unredacted browser network captures.

| Field | Record |
| --- | --- |
| Release, target, date and owner | |
| Approved backend, web, shared and mobile commits | |
| API specification checksum and compatible app versions | |
| Image digest, web checksum and signed mobile build IDs | |
| Oracle environment, schema change and restore evidence | |
| AWS account alias, region, release role and cost owner | |
| Route 53 names, ACM renewals, WAF, ALB, target health and proxy tests | |
| S3 web bucket, distribution ID, function revision and HTML version ID | |
| EC2 identity, EBS mount and restore point, ECR digest and rollback version | |
| Mail route, sending region, code-delivery evidence and scanner status | |
| Gateway hostname, TLS and cookie checks | |
| Secret rotation evidence and reviewer | |
| Worker heartbeat and completed job reference | |
| S01–S16, AWS01–AWS10 and F01–F08 results, skipped scope and evidence | |
| Open risks, named owners and deadlines | |
| Rollback artifacts, operator and escalation contact | |
| Decision and independent reviewer | Hold until reviewed |

**Individual check record** — Test ID · build · device or browser · synthetic preconditions · expected result · actual result · pass/fail/blocked/not run · redacted evidence · owner · next action.

## 14. References

### Project documents

- BIONS Developer Guide v2.0, especially sections 5–12 and 16–20. Use the later implementation reports to resolve differences in build and schema tooling.
- BIONS backend summary and guide review, updated 11 December 2026 at `62fc226`. These are dated reports. Use the selected commit and its OpenAPI document for release decisions.
- BIONS Frontend Developer Guide v1.5, sections 2, 8–12, 17, 19, 22–26 and 28.
- BIONS Mobile Developer Guide v1.3, sections 3, 7–10, 14–17.
- BIONS UX Laws Guide v1.0, especially the order review, uncertain reply and cross-device test tasks.
- BIONS Security, Integration and Deployment Guide, AWS edition v1.1, supplied for this project. Its backend status data is a dated snapshot.

### Client and release references

- **Clients** — [Vite environment variables](https://vite.dev/guide/env-and-mode), [React Native security](https://reactnative.dev/docs/security), [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/), [Expo environment variables](https://docs.expo.dev/guides/environment-variables/), [internal distribution](https://docs.expo.dev/build/internal-distribution/) and [Android APKs](https://docs.expo.dev/build-reference/apk/).
- **Containers and release** — [Compose services](https://docs.docker.com/reference/compose-file/services/), [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/), [GitHub Actions security](https://docs.github.com/en/actions/reference/security/secure-use) and [remediating leaked secrets](https://docs.github.com/en/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/remediating-a-leaked-secret).

### AWS implementation references

- **Account and access** — [IAM best practices](https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html), [GitHub OIDC](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws), [Secrets Manager](https://docs.aws.amazon.com/secretsmanager/latest/userguide/best-practices.html), [Session Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html), [IMDS options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html).
- **Network and infrastructure** — [VPC layout](https://docs.aws.amazon.com/vpc/latest/userguide/vpc-example-private-subnets-nat.html), [Systems Manager endpoints](https://docs.aws.amazon.com/systems-manager/latest/userguide/setup-create-vpc.html), [Private ECR pulls](https://docs.aws.amazon.com/AmazonECR/latest/userguide/vpc-endpoints.html), [ALB security groups](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-update-security-groups.html), [Target TLS](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-target-groups.html), [Health checks](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html).
- **Website delivery** — [S3 origin access control](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html), [S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html), [S3 versions](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html), [Certificate region](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cnames-and-https-requirements.html), [Route 53 aliases](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-to-cloudfront-distribution.html), [CloudFront Functions](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/example_cloudfront_functions_url_rewrite_single_page_apps_section.html).
- **API delivery** — [ALB origin protection](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/restrict-access-to-load-balancer.html), [Origin request policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-origin-request-policies.html), [Cache policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-cache-policies.html), [Authorisation headers](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/add-origin-custom-headers.html), [Error handling](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/HTTPStatusCodes.html), [Forwarded headers](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/x-forwarded-headers.html), [NGINX proxy settings](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).
- **Access and filtering** — [WAF IP sets](https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statement-type-ipset-match.html), [WAF associations](https://docs.aws.amazon.com/waf/latest/developerguide/web-acl-associating-aws-resource.html), [Oversize bodies](https://docs.aws.amazon.com/waf/latest/developerguide/waf-oversize-request-components.html), [Response headers](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/adding-response-headers.html).
- **Oracle** — [RDS licence choices](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Oracle.Concepts.Licensing.html), [Database privileges](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Oracle.Concepts.Privileges.html), [Oracle SSL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.Oracle.Options.SSL.html), [TCPS connections](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.Oracle.Options.SSL.Connecting.html), [Orderable instances](https://docs.aws.amazon.com/cli/latest/reference/rds/describe-orderable-db-instance-options.html), [Point-in-time recovery](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_PIT.html).
- **Email** — [Regional endpoints](https://docs.aws.amazon.com/general/latest/gr/ses.html), [SES sandbox](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html), [SMTP credentials](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html), [SMTP TLS](https://docs.aws.amazon.com/ses/latest/dg/smtp-connect.html).
- **Release and recovery** — [ECR image push](https://docs.aws.amazon.com/AmazonECR/latest/userguide/docker-push-ecr-image.html), [Container scanning](https://docs.aws.amazon.com/AmazonECR/latest/userguide/image-scanning.html), [S3 publication](https://docs.aws.amazon.com/cli/latest/reference/s3api/put-object.html), [Invalidations](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Invalidation.html), [EBS snapshots](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-creating-snapshot.html).
- **Observability and cost** — [CloudWatch agent](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/Install-CloudWatch-Agent.html), [CloudTrail data events](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html), [CloudFront log fields](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logging.html), [AWS Budgets](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html), [Well-Architected review](https://aws.amazon.com/architecture/well-architected/).
