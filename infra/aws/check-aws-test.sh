#!/usr/bin/env bash
# Stops when you are signed in to another AWS account than the approved one. Start every block of AWS commands with it.
# The brackets make a stop, or a later error, end the block and not your terminal (docs/runbooks/aws-server.md):
#   ( source infra/aws/check-aws-test.sh
#     aws ... )
set -euo pipefail
: "${BIONS_TEST_ACCOUNT_ID:?set it to the 12 digits of the approved AWS TEST account}"
export AWS_REGION=ap-southeast-3 AWS_PAGER=""
# On Windows the AWS CLI ends its lines with a carriage return.
[[ "$(aws sts get-caller-identity --query Account --output text | tr -d '\r')" == "$BIONS_TEST_ACCOUNT_ID" ]] || { echo "Stopped: this is another AWS account." >&2; exit 1; }
