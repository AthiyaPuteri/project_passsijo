#!/usr/bin/env bash
# Starts the TEST server. bions.service runs it at every boot, with /etc/bions/release.env.
set -euo pipefail
cd "$(dirname "$0")"
data=${BIONS_DATA_DIR:-/srv/bions-test}
run=${BIONS_RUN_DIR:-/run/bions-test}
fail() { echo "$1" >&2; exit 1; }

: "${SITE_ORIGIN:?}" "${AWS_REGION:?}"
[[ "${BIONS_IMAGE:-}" =~ ^[0-9]{12}\.dkr\.ecr\.$AWS_REGION\.amazonaws\.com/bions-backend@sha256:[0-9a-f]{64}$ ]] \
  || fail "BIONS_IMAGE must be bions-backend in our own registry, with its sha256 digest."
# Without the data disk Oracle would start with a new, empty database.
mountpoint -q "$data" || fail "The data disk is not mounted at $data."

umask 077
mkdir -p "$run/tls"
aws secretsmanager get-secret-value --secret-id bions/test/app --query SecretString --output text > "$run/app.env"
# The load balancer encrypts the line but does not check who signed the certificate, so a new one at every start will do.
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj /CN=bions-test -keyout "$run/tls/key.pem" -out "$run/tls/cert.pem" 2>/dev/null

# Only a new image needs the registry, so a reboot does not depend on it.
if ! docker image inspect "$BIONS_IMAGE" >/dev/null 2>&1; then
  registry=${BIONS_IMAGE%%/*}
  [[ "$registry" == "$(aws sts get-caller-identity --query Account --output text)".* ]] || fail "BIONS_IMAGE is in the registry of another AWS account."
  trap 'docker logout "$registry" >/dev/null' EXIT
  aws ecr get-login-password | docker login --username AWS --password-stdin "$registry" >/dev/null
fi
# All images now: the first set-up needs the backend image before the API starts.
docker compose pull --quiet --policy missing
# Any words after start.sh name the parts to start; none means all of them.
docker compose up -d --wait "$@"
