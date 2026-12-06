#!/usr/bin/env bash
# Run the design audit at every size the app must work at: phone, phone with
# 200% text, tablet and desktop. Build and serve first (see tools/design-audit.mjs).
# Usage: bash tools/audit-all-sizes.sh   (STRICT=1 exits non-zero on tap targets or overflow)
set -u
fail=0
run() {
  echo "== $1x$2 text x$3"
  OUT="design-audit-out/$1x$2-t$3" WIDTH="$1" HEIGHT="$2" TEXT_SCALE="$3" node tools/design-audit.mjs || fail=1
}
run 390 844 1
run 390 844 2
run 820 1180 1
run 1440 900 1
exit $fail
