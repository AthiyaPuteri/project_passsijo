#!/usr/bin/env bash
# Every minute (worker-beat.timer): tells CloudWatch that this server does its work. The alarm rings when this message
# stays away, so it rings when the whole server is gone, and for everything below: a disk that fills up, a site that does
# not answer, no sign-in codes, a stopped or stuck worker, a job or an item that keeps failing, and wrong data.
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }

# Oracle stops when its disk is full.
full=$(df --output=pcent,target / "${BIONS_DATA_DIR:-/srv/bions-test}" | awk 'NR > 1 && $1 + 0 > 85 { print $2, $1 }')
[[ -z "$full" ]] || fail "Almost full: $full"
# The way of a visitor: NGINX, the API, the database. -k because NGINX gets a new certificate of its own at every start.
curl -fsSk --max-time 10 -o /dev/null https://127.0.0.1:8443/health/ready || fail "The API does not answer through NGINX."
curl -fsS --max-time 5 -o /dev/null http://127.0.0.1:8025/readyz || fail "The test mailbox does not answer, so nobody can read a sign-in code."

docker exec bions-test-worker-1 node -e '
  fetch("http://127.0.0.1:3101/health/worker", { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).then((w) => {
    const failing = Object.keys(w.jobs).filter((name) => !(Date.now() - Date.parse(w.jobs[name].lastSuccessAt) <= w.staleAfterMs));
    const problems = [
      !w.ticking && "it is stuck",
      failing.length && `jobs without a recent success: ${failing.join(", ")}`,
      w.attention === null ? "the waiting work could not be read" : w.attention?.length && `needs a person: ${w.attention.join(", ")}`,
      w.dataCheck?.problems > 0 && `the data check found ${w.dataCheck.problems} problems`,
    ].filter(Boolean);
    if (problems.length) throw new Error(`The worker: ${problems.join("; ")}`);
  }).catch((error) => { console.error(error.message); process.exit(1); });
'
aws cloudwatch put-metric-data --namespace bions-test --metric-name WorkerBeat --value 1
