#!/usr/bin/env bash
# Usage: MAKEHUMAN_DATA=<makehuman/data> REALISTIC_OUT=public/realistic scripts/realistic/build.sh
set -euo pipefail
: "${MAKEHUMAN_DATA:?folder with 3dobjs/, targets/ and rigs/}" "${REALISTIC_OUT:?output folder}"
export PYTHONPATH="$(cd "$(dirname "$0")" && pwd)" PYTHONDONTWRITEBYTECODE=1
MAKEHUMAN_DATA="$(realpath "$MAKEHUMAN_DATA")"; REALISTIC_OUT="$(realpath -m "$REALISTIC_OUT")"
export MAKEHUMAN_DATA REALISTIC_OUT
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$work"
for step in prep skin export gear; do python3 "$PYTHONPATH/$step.py"; done
