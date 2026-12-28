#!/usr/bin/env bash
# Puts the web app of the AWS TEST server in its private S3 bucket. It deletes nothing there: open tabs keep working, and
# going back is putting the earlier index.html back. How to use it: docs/runbooks/aws-server.md.
#
#   bash infra/aws/publish-web.sh <folder>    the build that CI made and tested (its artifact "web-aws")
#   bash infra/aws/publish-web.sh             builds the commit you have here first
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
fail() { echo "Stopped: $1" >&2; exit 1; }
# On Windows the AWS CLI ends its lines with a carriage return.
ask() { aws "$@" --output text | tr -d '\r'; }
# One line per file; CI makes the same list. The star is how sha256sum on Windows marks a file.
checksums() { find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum | sed 's| \*|  |'; }
: "${BIONS_TEST_WEB_BUCKET:?}"
bucket=$BIONS_TEST_WEB_BUCKET
# shellcheck source=check-aws-test.sh
source "$here/check-aws-test.sh"

if [[ $# -gt 0 ]]; then
  cd "$1"
  commit=$(<commit.txt)
  [[ "$(checksums)" == "$(<sha256.txt)" ]] || fail "these are not the files that CI made."
else
  cd "$here/../../frontend"
  [[ -z "$(git status --porcelain -- .)" ]] || fail "frontend/ has changes that are not in a commit."
  git merge-base --is-ancestor HEAD origin/main || fail "this commit is not in main (git fetch, if it was merged just now)."
  commit=$(git rev-parse HEAD)
fi

aws s3api head-bucket --bucket "$bucket" --expected-bucket-owner "$BIONS_TEST_ACCOUNT_ID" >/dev/null || fail "the bucket is not in this account."
[[ "$(ask s3api get-bucket-versioning --bucket "$bucket" --query Status)" == Enabled ]] || fail "the bucket keeps no versions."
closed=$(ask s3api get-public-access-block --bucket "$bucket" \
  --query 'PublicAccessBlockConfiguration.[BlockPublicAcls,IgnorePublicAcls,BlockPublicPolicy,RestrictPublicBuckets]') || true
[[ "$closed" == $'True\tTrue\tTrue\tTrue' ]] || fail "the bucket is not closed to the public."

# Built here, because dist/ may hold the demo or the localhost build.
[[ $# -gt 0 ]] || npm run build:aws
# _redirects is for Netlify and stays behind. A new kind of file needs a type below first.
unknown=$(find dist ! -type d ! -path 'dist/assets/index-*.js' ! -path 'dist/assets/index-*.css' ! -name '*.svg' ! -name '*.png' \
  ! -name '*.webp' ! -name '*.md' ! -name LICENSE ! -path dist/index.html ! -path dist/_redirects)
[[ -z "$unknown" ]] || fail "no rule for $unknown"
node "$here/../../backend/scripts/secret-scan.js" --dir dist || fail "the build holds something that looks like a secret."
# The scan skips a larger file without a word.
[[ -z "$(find dist -size +2M)" ]] || fail "a file is too large for the secret scan (MAX_BYTES in secret-scan.js)."

index_version() { ask s3api head-object --bucket "$bucket" --key index.html --query VersionId 2>/dev/null || echo none; }
before=$(index_version)
# The types are named because the AWS CLI on Windows can guess them wrong, and a browser then refuses the script.
put() { aws s3 cp dist/ "s3://$bucket/" --recursive --no-follow-symlinks --only-show-errors --exclude '*' "$@"; }
# Only these two get a new name when they change. Logos and icons keep their name, so browsers must ask again.
year='public, max-age=31536000, immutable'
put --include 'assets/index-*.js' --content-type 'text/javascript; charset=utf-8' --cache-control "$year"
put --include 'assets/index-*.css' --content-type 'text/css; charset=utf-8' --cache-control "$year"
put --include '*.svg' --content-type image/svg+xml --cache-control no-cache
put --include '*.png' --content-type image/png --cache-control no-cache
put --include '*.webp' --content-type image/webp --cache-control no-cache
put --include '*.md' --include '*LICENSE' --content-type 'text/plain; charset=utf-8' --cache-control no-cache
# Last: from here on people get the new version.
put --include index.html --content-type 'text/html; charset=utf-8' --cache-control no-cache
cat <<RECORD
Published. For the release record:
  commit                      $commit
  checksum of the web build   $(checksums | sha256sum | cut -c1-64)
  index.html, version before  $before
  index.html, version now     $(index_version)
RECORD
