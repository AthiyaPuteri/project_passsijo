# Runbook: the AWS TEST server

One private EC2 host runs Oracle Free, the API, the worker, NGINX and a closed test mailbox. The web pages come from a private S3 bucket through CloudFront. The files are in `infra/aws/`. Why this set-up: [decision 0009](../decisions/0009-production-topology-open.md).

**For a short, closed demo with made-up data only.** Oracle Free gets no security patches. Never put real customer data on it, and agree on an end date before you start.

**Status:** rehearsed on 27 December 2026 on this computer, with stand-ins for AWS, CloudFront and the load balancer. Rehearsed again on 28 December with everything that changed since: the rights and the last check in `setup-database.sh`, the time limits and logs of NGINX, and the virus scanner. **It has never run on EC2.** Not rehearsed: the steps in sections 5 to 7 for a new version, passwords, restore on a second disk, and clean-up. The scripts `start.sh` and `publish-web.sh` were tried with stand-ins for `aws` and `docker`. Expect small surprises, and write them down here.

| For | Follow |
| --- | --- |
| Account, network, phone | Sections 9.2, 9.3 and 9.10 of the [AWS guide](../BIONS-Security-Integration-Deployment-Guide-AWS-v1.1.md) |
| Load balancer | Section 9.7 of the guide, "Encrypted ALB target", **steps 2 to 4**: health check, everything refused (403) unless a rule allows it, and append mode |
| CloudFront, WAF and S3 | Section 9.8 of the guide, with the page rule of section 4 below |
| Everything else | This page, in place of 9.4 to 9.7 and 9.9 |

First read [which values in the guide do not fit](../integration/08-aws-readiness.md#values-in-the-guide-that-do-not-fit-this-project).

**Keep the filled release record in a private place,** for example a private drive of the team: account number, image digest, web checksum, and the ids of the bucket, distribution, disks and snapshots. Never in this public repository. The form is in [07-release-record.md](../integration/07-release-record.md).

## 1. What the host needs

| Part | Choice |
| --- | --- |
| Machine | x86-64, 2 CPUs, 8 GB memory. The whole set used about 2.9 GB in the rehearsal, almost all of it Oracle |
| Network | A private subnet, no public address, no SSH. The security group lets in port 8443 from the load balancer only. A way out (NAT) to download the images |
| Metadata | IMDSv2 required, **hop limit 1**, so the containers cannot use the host's AWS rights |
| System disk | **Encrypted**, 30 GB. Docker keeps the settings of the containers there, passwords included. The images take about 4 GB, and each new version 0.4 GB more |
| Data disk | A separate encrypted disk of 30 GB, mounted at `/srv/bions-test` by its UUID. It holds the database **and** the private files, so one snapshot has both from the same moment |
| Programs | Docker Engine, Compose v2, AWS CLI v2, Git, OpenSSL |
| Rights of the host | Amazon's own policy `AmazonSSMManagedInstanceCore` (Session Manager) and [`host-rights.json`](../../infra/aws/host-rights.json): pull from this one ECR repository, read the one secret `bions/test/app`, send the message for the alarm. Nothing else |
| Tags | `Project=BIONS`, `Environment=TEST`, `Owner`, `EndDate`, on **everything** you make. Section 7 uses them to find what still costs money |

The load balancer's target is HTTPS on 8443 with health check `/health/ready`.

**Before AWS commands on your own computer** (Git Bash, in the project folder, signed in to AWS yourself), once per terminal:

```bash
export BIONS_TEST_ACCOUNT_ID=<12 digits>
tags=(Key=Project,Value=BIONS Key=Environment,Value=TEST Key=Owner,Value=<your name> Key=EndDate,Value=<YYYY-MM-DD>)
```

Every block below is between brackets and starts with `check-aws-test.sh`. That stops the block when you are signed in to another account. Keep both when you add commands.

## 2. Upload the image

GitHub builds the image, tests it, scans it for known weak packages, and only then sends that same image to Amazon's registry. No Amazon key is stored in GitHub: AWS trusts this repository's `aws-test` environment and gives the job a sign-in that ends by itself.

**Once, on your own computer.** First put your account number in the place of `REPLACE_ACCOUNT_ID` in a copy of both `github-role-*.json` files; the account number does not belong in this public repository.

```bash
( source infra/aws/check-aws-test.sh
  aws ecr create-repository --repository-name bions-backend --tags "${tags[@]}" \
    --image-tag-mutability IMMUTABLE --image-scanning-configuration scanOnPush=true
  aws iam create-open-id-connect-provider --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com --tags "${tags[@]}"
  aws iam create-role --role-name bions-test-image-upload --tags "${tags[@]}" --assume-role-policy-document file://<copy of github-role-trust.json>
  aws iam put-role-policy --role-name bions-test-image-upload --policy-name upload --policy-document file://<copy of github-role-rights.json> )
```

**Once, in GitHub:** Settings → Environments → new environment `aws-test`:
- Deployment branches: **only `main`**. Without this, a changed workflow on any branch of this repository could use the AWS role.
- Required reviewers: yourself, so nothing is uploaded without a click.
- Environment variable `AWS_ACCOUNT_ID`: your account number. It is not a secret, and the job hides it in the log.

**For every new version:** Actions → CI → Run workflow → branch `main` → tick "upload". When all checks have passed, the job's summary shows the `BIONS_IMAGE=…` line for `release.env` below. The same run also keeps the tested web build for section 4, for 30 days.

**Look at Amazon's own scan before you use the image.** It can know a weak point that ours did not:

```bash
( source infra/aws/check-aws-test.sh
  aws ecr describe-image-scan-findings --repository-name bions-backend --image-id imageDigest=sha256:<digest> \
    --query '[imageScanStatus.status, imageScanFindings.findingSeverityCounts]' )
```

`COMPLETE` without `HIGH` or `CRITICAL` is good. Otherwise read the findings in the ECR console first.

If AWS answers `Not authorized to perform sts:AssumeRoleWithWebIdentity`, compare the `sub` line in `github-role-trust.json` with `gh api repos/wolfdroid/project_passsijo/actions/oidc/customization/sub`. The numbers in it are the ids of the owner and the repository, so a renamed or copied repository cannot take over the role.

## 3. Set up a new server, once

**On AWS:** make the secret `bions/test/app` in Secrets Manager. Its text is [`app.env.example`](../../infra/aws/app.env.example) with new values. Do not reuse anything from `backend/.env`. Keep the closed test mailbox: the demo users have made-up addresses (`@example.com`), so with Amazon's e-mail service (SES) none of them, and no demo staff, can get a sign-in code. With SES, `MAIL_FROM` must be an address that Amazon has verified, and every customer and staff user needs a real address.

**On the host**, as root through Session Manager (`sudo -i`), with the data disk mounted:

```bash
install -d -o 54321 -g 54321 -m 750 /srv/bions-test/oracle
install -d -o 1000 -g 1000 -m 750 /srv/bions-test/private-files
git clone https://github.com/wolfdroid/project_passsijo.git /opt/bions
install -m 644 /opt/bions/infra/aws/bions.service /etc/systemd/system/
mkdir -p /etc/bions
```

Write `/etc/bions/release.env`. It holds no secrets:

```bash
BIONS_IMAGE=<account>.dkr.ecr.ap-southeast-3.amazonaws.com/bions-backend@sha256:<digest>
SITE_ORIGIN=https://<the address people open>
AWS_REGION=ap-southeast-3
```

Start the database, then fill it. `setup.env` is [`setup.env.example`](../../infra/aws/setup.env.example) with two new passwords:

```bash
set -a; . /etc/bions/release.env; set +a
cd /opt/bions/infra/aws
bash start.sh oracle mailpit
install -m 600 setup.env.example /run/bions-test/setup.env
nano /run/bions-test/setup.env     # fill in the two passwords
bash setup-database.sh
rm /run/bions-test/setup.env
```

Expected at the end: `Data check passed: no problems found.` and `The database is ready.`

| It stops at | Meaning |
| --- | --- |
| `ORA-01920` | The two users exist already; nothing was changed. **Good only if an earlier run ended with "The database is ready."** |
| `ORA-20001` | A view or trigger is broken or switched off, so the ledger rules may not work. Do not use this database |
| Anything else, halfway | Tables, demo data or price history are missing |

To start again after a run that stopped halfway, **on a new server only, because this deletes the database**: `docker compose down`, then `find /srv/bions-test/oracle -mindepth 1 -delete`, then again from `bash start.sh oracle mailpit`.

Then start everything, also after every reboot:

```bash
systemctl enable --now bions
```

If a start fails, for example because the secret cannot be read for a moment, it tries again every 30 seconds.

**Before you share the address,** with the web pages of section 4 in place:

1. **Sign in as `sim.admin`** and read the code in the mailbox (section 5). This proves that codes arrive. If not, look for `sign_in_code_not_sent` in the log of the API.
2. **Read and approve the terms:** Kontrol Simulasi → "Ketentuan dan privasi" → "Setujui teks ini". Until an ADMIN does this, no new customer can open an account. Approving cannot be undone.
3. **Sign in as `sim.budi`,** ask for the statement of a past month under Dokumen, wait for it and download it. This proves that the worker makes files and the API can read them.
4. **Prove that NGINX logs no receipt key** while the API is away. Expected: `502`, then `0`.

   ```bash
   docker compose stop api
   curl -sk -o /dev/null -w '%{http_code}\n' https://127.0.0.1:8443/api/v1/requests/my-test-key
   docker compose logs nginx | grep -c my-test-key
   docker compose start api
   ```

5. **Run the acceptance checks** from your own computer, in the project folder, while port 8025 is forwarded (section 5). Expected: 8 of 8. They leave two test customers (`uji.…`) behind.

   ```bash
   ACCEPTANCE_TEST_HOST=<your domain> npm --prefix backend run test:acceptance -- https://<your domain>
   ```

6. **Make a snapshot** (section 6).

### The alarm for the worker

Without the worker the site still opens, but no order fills. So the host sends a message to CloudWatch every minute, but only while all is well. When the message stays away, you get an e-mail. That covers:

- a worker that is stopped or stuck, a job or item that keeps failing, work that waits too long, and wrong data;
- the way of a visitor: NGINX, the API and the database;
- the test mailbox, because without it nobody can read a sign-in code;
- a disk that is more than 85% full, and a server that is gone.

It does not see CloudFront, the load balancer, or an e-mail that Amazon (SES) refuses.

**On the host**, after everything runs:

```bash
install -m 644 /opt/bions/infra/aws/worker-beat.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now worker-beat.timer
systemctl start worker-beat && echo sent     # sends one now, so a missing right shows here
```

**On your own computer:**

```bash
( source infra/aws/check-aws-test.sh
  aws sns create-topic --name bions-test-alarm --tags "${tags[@]}"
  aws sns subscribe --topic-arn "arn:aws:sns:$AWS_REGION:$BIONS_TEST_ACCOUNT_ID:bions-test-alarm" --protocol email --notification-endpoint <your e-mail address> )
```

Click the link in the e-mail from Amazon first; without that no alarm reaches you. Then:

```bash
( source infra/aws/check-aws-test.sh
  topic="arn:aws:sns:$AWS_REGION:$BIONS_TEST_ACCOUNT_ID:bions-test-alarm"
  aws cloudwatch put-metric-alarm --alarm-name bions-test-worker --tags "${tags[@]}" \
    --alarm-description "The BIONS TEST server needs a look: docs/runbooks/aws-server.md, section 5" \
    --namespace bions-test --metric-name WorkerBeat --statistic Sum --period 60 --evaluation-periods 5 \
    --threshold 1 --comparison-operator LessThanThreshold --treat-missing-data breaching \
    --alarm-actions "$topic" --ok-actions "$topic" )
```

**And one for the costs.** It sends an e-mail at 80% of the amount per month. It only warns; it stops nothing:

```bash
( source infra/aws/check-aws-test.sh
  aws budgets create-budget --account-id "$BIONS_TEST_ACCOUNT_ID" \
    --budget '{"BudgetName":"bions-test","BudgetLimit":{"Amount":"<US dollars>","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
    --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"<your e-mail address>"}]}]' )
```

**Try it once, before anyone uses the demo:** `docker stop bions-test-worker-1` on the host. The e-mail should come after 5 to 10 minutes; CloudWatch [looks a little further back](https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/alarms-and-missing-data.html) before it believes that a message is missing. Then `docker start bions-test-worker-1`, and a second e-mail says that all is well.

## 4. The web pages

Make the bucket, the distribution and the web filter (WAF) as in section 9.8 of the guide, **with the filter on before anything is published**. Two parts come from this project:

```bash
( source infra/aws/check-aws-test.sh
  aws cloudfront create-function --name bions-test-pages --function-config "Comment=BIONS page rule,Runtime=cloudfront-js-2.0" --function-code fileb://infra/aws/page-rule.js
  aws cloudfront publish-function --name bions-test-pages --if-match <the ETag it answered>
  aws cloudfront create-response-headers-policy --response-headers-policy-config file://infra/aws/web-headers.json )
```

| Path in CloudFront | From | Methods | Protocol | Page rule | Headers policy | Cache |
| --- | --- | --- | --- | --- | --- | --- |
| `/api` and `/api/*` | Load balancer | All seven (GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE) | HTTPS only | **No** | No, the API sends its own | `CachingDisabled`, `AllViewerExceptHostHeader` |
| `/assets/*` | Bucket | GET, HEAD | Redirect to HTTPS | No | Yes | `CachingOptimized` |
| Everything else | Bucket | GET, HEAD | Redirect to HTTPS | Yes, on "viewer request" | Yes | `CachingDisabled` |

**Leave the logs of CloudFront, WAF and the load balancer off.** They store whole addresses, and an address can hold a receipt key. If you need them for a problem, leave out the address, the query, the cookies and the header `X-Bions-Origin`, and delete the logs afterwards.

**Before you change CloudFront or WAF,** save the present settings, so you can put them back. The files hold the secret header, so keep them in the private place of the release record:

```bash
( source infra/aws/check-aws-test.sh
  aws cloudfront get-distribution-config --id <distribution> > <private folder>/cloudfront.json
  aws wafv2 get-web-acl --scope CLOUDFRONT --region us-east-1 --name <name> --id <id> > <private folder>/waf.json )
```

### Publish the web

Use the build that CI tested, from the **same run** as the image. Whoever publishes needs only the rights in [`web-publisher-rights.json`](../../infra/aws/web-publisher-rights.json), with the name of the bucket in the place of `REPLACE_WEB_BUCKET`.

```bash
gh run download <number of the run> --name web-aws --dir <new empty folder>
export BIONS_TEST_WEB_BUCKET=<bucket>
bash infra/aws/publish-web.sh <that folder>
```

Without a folder the script builds the web itself, but only from a commit that is in `main`, and only when `frontend/` has no other changes. Run `npm --prefix frontend ci` first. It leaves the AWS build in `frontend/dist`; run `npm --prefix frontend run build:gateway` before you use `https://localhost` again.

It stops when the account is another one, when the bucket is public or keeps no versions, when a file is not the one that CI made, or when the build holds something that looks like a secret. It deletes nothing, so people with an open tab are not disturbed. At the end it prints four lines for the release record.

**To go back,** put the earlier `index.html` back. Its files are still in the bucket. Take the version from the release record ("version before"):

```bash
( source infra/aws/check-aws-test.sh
  aws s3api copy-object --bucket "$BIONS_TEST_WEB_BUCKET" --key index.html \
    --copy-source "$BIONS_TEST_WEB_BUCKET/index.html?versionId=<version before>" )
```

## 5. Daily use

On the host, as root (`sudo -i`), first load the settings. Every `docker compose` command on this page needs them:

```bash
set -a; . /etc/bions/release.env; set +a
cd /opt/bions/infra/aws
```

| To | Do |
| --- | --- |
| See if it runs | `systemctl status bions`, then `docker compose ps` |
| Start the day | Open Status Layanan in the staff console and look under "Perlu perhatian". The demo data starts with one failed document and one file that waits for the scanner; anything else needs a look. The alarm does not cover every line there |
| Read a sign-in code | Forward port 8025 through Session Manager (`AWS-StartPortForwardingSession`) and open `http://localhost:8025`. Everyone who can do this can sign in as anyone, so keep it to the testers |
| Read the logs | `docker compose logs --since 1h api worker` |
| Answer an alarm e-mail | `journalctl -u worker-beat -n 20` says what is wrong. Read the worker's log for the reason. Save the logs (below), then `systemctl restart bions`. If the host does not answer at all, look at it in the EC2 console |
| Save the logs | `( umask 077; docker compose logs --no-color api worker > "/srv/bions-test/logs-$(date -u +%Y%m%dT%H%MZ).txt" )`. A new version makes new containers, and the logs of the old ones are gone |
| Check the data by hand | `docker compose run --rm setup scripts/check-data.js`. The worker also does it at every start: `docker compose logs worker \| grep data_check` |
| Add a staff user | `docker compose run --rm setup scripts/staff-create.js --username ops.ani --email ops.ani@bions.test --role TRADING_OPS --reason "Tester for the demo, added by <your name>" --expires <YYYY-MM-DD>`. It asks for a password. Roles: MODERATOR, SUPPORT, RESEARCH_PUBLISHER, COMPLIANCE, TRADING_OPS, AI_OPS, SECURITY_OPS, ADMIN |
| Change a table, view or trigger | Not possible without losing the data ([0001](../decisions/0001-schema-generator-not-flyway.md)). `systemctl stop bions`, `docker compose down`, empty both folders in `/srv/bions-test`, and fill the database again as in section 3 |

**What is off:** uploads and the AI chat (no key). The API answers both with a clear message.

### Put a new version on

1. **Upload the image** and look at its scan (section 2).
2. **Pause new orders:** Kontrol Simulasi → "Pengiriman order" → off. People can still look and cancel.
3. **Save the logs** (table above).
4. **Stop and make a snapshot** (section 6, steps 1 and 2). Leave the server stopped.
5. **Change the version.** In `/etc/bions/release.env` put `#` before the old `BIONS_IMAGE` line and add the new line below it. The old line is your way back. Then get the matching files:

   ```bash
   git -C /opt/bions rev-parse HEAD      # the commit you leave: write it next to the old line
   git -C /opt/bions fetch && git -C /opt/bions checkout <commit of the image>
   install -m 644 /opt/bions/infra/aws/{bions.service,worker-beat.service,worker-beat.timer} /etc/systemd/system/
   systemctl daemon-reload
   ```

6. **Start:** `systemctl start bions`, and load the settings again. A stop and start took about 20 seconds in the rehearsal.
7. **Check:** `docker compose logs worker | grep data_check` must say `data_check_passed`, and Status Layanan must show nothing new. Sign in once.
8. **Publish the web** of the same run (section 4), then switch "Pengiriman order" on.
9. **A few days later,** remove images older than the previous version, or they fill the disk: `docker image ls --digests`, then `docker image rm <image id>`.

**To go back,** do steps 2 to 8 with the old line and the old commit, and put the old `index.html` back. This works only when both versions use the same database definition; otherwise the older one refuses to start. If the new version damaged data, restore the snapshot of step 4 (section 6).

### Allow uploads

The virus scanner is ready but off, because it needs 1 to 3 GB of memory. Add three lines to `/etc/bions/release.env`, then `systemctl restart bions`:

```bash
COMPOSE_PROFILES=uploads
UPLOADS_ENABLED=true
CLAMAV_HOST=clamav
```

The first start takes some minutes. Load the settings again; then `docker compose ps clamav` must say `healthy`. Send a picture in a post, and check that it can be opened after a moment. To switch it off, first `docker compose stop clamav`, then remove the three lines and restart.

### Replace a password or key

After a leak, follow [incident.md](incident.md#8-a-password-or-key-leaked) too. Change the secret `bions/test/app` in the Secrets Manager console, never on a command line. Then, per value:

| Value | After the change of the secret |
| --- | --- |
| `JWT_SECRET_HEX` | `systemctl restart bions`. Never put a leaked key in `JWT_PREVIOUS_SECRET_HEX`: it would go on working |
| `DB_PASSWORD` | The steps below. **A restart alone is not enough:** Oracle still has the old password, and the API would not start |
| `SMTP_PASSWORD` | `systemctl restart bions`, then delete the old key of the e-mail service in AWS |

```bash
docker compose stop nginx api worker      # or their tries with the old password lock the user
new=$(aws secretsmanager get-secret-value --secret-id bions/test/app --query SecretString --output text | sed -n 's/^DB_PASSWORD=//p' | tr -d '\r')
docker compose exec -T oracle sqlplus -s / as sysdba <<SQL
WHENEVER SQLERROR EXIT FAILURE
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER USER bions_app IDENTIFIED BY "$new" ACCOUNT UNLOCK;
EXIT
SQL
unset new
docker compose run --rm setup scripts/db-check.js      # still has the old password: must fail with ORA-01017
systemctl restart bions
docker compose run --rm setup scripts/db-check.js      # must pass
```

The password of `bions_owner` is not on the server. Change it with the same block, with that name and the new password from your password manager typed after `read -rs new`.

## 6. Backup and restore

**When:** after the set-up, before every new version, and at the end of each test day. Nothing does this for you, and nobody is told when the last one is old.

Oracle has to be stopped, so the demo is away for a moment. If that takes longer than five minutes, the alarm e-mail comes too.

1. On the host: `systemctl stop bions && sync`. Then `docker ps` must show **nothing**. After a start that failed, `systemctl stop` does nothing; stop the rest with `docker compose stop` (settings loaded as in section 5).
2. On your own computer, because the host has no right to do this:

   ```bash
   ( source infra/aws/check-aws-test.sh
     aws ec2 create-snapshot --volume-id <data disk> --description "BIONS TEST" \
       --tag-specifications "ResourceType=snapshot,Tags=[{Key=Project,Value=BIONS},{Key=Environment,Value=TEST},{Key=Owner,Value=<your name>},{Key=EndDate,Value=<YYYY-MM-DD>}]" )
   ```

3. As soon as that command answers, on the host: `systemctl start bions`. The snapshot finishes by itself.
4. Write the id of the snapshot, the image and the commit in the release record.

### Restore

People come in last, and the worker just before them: it fills orders and sends every message that was still waiting. Not yet practised on AWS; practised on localhost with [backup-restore.md](backup-restore.md).

1. **Stop:** save the logs (section 5), then `systemctl disable --now bions`. `docker ps` must show nothing.
2. **Take the old disk away:** `umount /srv/bions-test`, then detach it in EC2. **Keep it, detached,** until all is checked. A disk from a snapshot has the same UUID, so with both attached the wrong one can be mounted.
3. **Put the new disk in:** make a disk from the snapshot in the same zone, attach it, `mount /srv/bions-test`. `lsblk -o NAME,SERIAL,MOUNTPOINTS` must show the id of the **new** disk there.
4. **Start only the database,** with the settings loaded as in section 5: `bash start.sh oracle mailpit`. If the password in the secret was changed after the snapshot, set it again in Oracle first: only the lines from `new=` to `unset new` of the block in section 5. **Not `systemctl restart bions`:** that would open the site before the checks below.
5. **End all sessions.** The snapshot brings back sessions that people, or staff after a stolen phone, have ended since then:

   ```bash
   docker compose exec -T oracle sqlplus -s / as sysdba <<'SQL'
   WHENEVER SQLERROR EXIT FAILURE
   ALTER SESSION SET CONTAINER = FREEPDB1;
   ALTER SESSION SET CURRENT_SCHEMA = bions_owner;
   UPDATE bns_refresh_token SET status = 'REVOKED', revoked_at = SYS_EXTRACT_UTC(SYSTIMESTAMP) WHERE status = 'ACTIVE';
   UPDATE bns_auth_session SET status = 'REVOKED', revoked_at = SYS_EXTRACT_UTC(SYSTIMESTAMP), revoke_reason = 'ADMIN_REVOKED' WHERE status = 'ACTIVE';
   COMMIT;
   SELECT status, COUNT(*) AS messages_waiting FROM bns_outbox_event WHERE status IN ('PENDING', 'PROCESSING', 'RETRY') GROUP BY status;
   SELECT COUNT(*) AS emails_waiting FROM bns_notification_delivery WHERE channel = 'EMAIL' AND status = 'QUEUED';
   EXIT
   SQL
   ```

   The last two numbers are what the worker will send. If that is wrong, find out why before step 8.
6. **Check the database:** `docker compose run --rm setup scripts/db-check.js`, then the same with `scripts/check-data.js`. Both must pass.
7. **Check the files.** This compares every stored file with its checksum, downloads a document as `sim.budi`, and checks that `sim.rina` cannot get it. It empties the test mailbox:

   ```bash
   bash start.sh api
   read -rsp 'Password of the demo users: ' DEV_DEMO_PASSWORD; export DEV_DEMO_PASSWORD
   docker compose run --rm -e DEV_DEMO_PASSWORD setup scripts/restore-check.js; unset DEV_DEMO_PASSWORD
   ```

   Expected at the end: `Restore check passed.` The `info` line says from when the newest record is; everything after that is lost.
8. **Start the worker:** `bash start.sh worker`, then `docker compose logs worker | grep data_check` must say `data_check_passed`.
9. **Let people in:** `systemctl enable --now bions`. Write down how long it took and what was lost.

## 7. After the demo

**First save, then delete.**

1. **Close the door:** empty the list of testers in WAF.
2. **Save** the logs (section 5), the test results and the release record in the private place. Write down what is still open: orders, transfers, support questions.
3. **Decide** if you keep one snapshot, who owns it, and until when.
4. **Delete the alarm** `bions-test-worker` and the topic `bions-test-alarm`, or stopping the server sends you an e-mail.
5. **Delete everything else.** The first line costs money every hour, also when nobody uses it:

   | Costs money | Delete too |
   | --- | --- |
   | The host, both disks, the **load balancer**, the **NAT gateway**, public addresses, private endpoints | Target group, security groups, subnets, VPC |
   | Snapshots, the image registry, the bucket with all its versions, logs | The role `bions-test-image-upload` and the sign-in provider of GitHub, the roles of the host and the publisher |
   | CloudFront, the web filter (WAF, in `us-east-1`), the secret, the DNS zone | Both certificates, the page rule, the headers policy, the budget `bions-test`, the GitHub environment `aws-test` |

6. **Look for what is left,** once as written and once with `--region us-east-1` for CloudFront and WAF. It shows only what has a tag, and no roles:

   ```bash
   ( source infra/aws/check-aws-test.sh
     aws resourcegroupstaggingapi get-resources --tag-filters Key=Project,Values=BIONS --query 'ResourceTagMappingList[].ResourceARN' --output text )
   ```

7. **Look at the bill** a day later, and again at the end of the month.
