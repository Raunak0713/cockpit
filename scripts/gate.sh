#!/usr/bin/env bash
# Cockpit gate. Fast by default; `--full` adds e2e/chaos/perf/live smoke.
# Rule (owner directive): no commit unless this exits 0. Never bypass the hook.
set -euo pipefail
cd "$(dirname "$0")/.."
FULL=0
[ "${1:-}" = "--full" ] && FULL=1
mkdir -p .gate

step() { printf "\n▶ %-28s %s\n" "$1" "$2"; }

step "typecheck" "tsc --noEmit"
bun run typecheck

step "lint" "biome check"
bun run lint

step "scan:tests" "forbidden bypass patterns"
bun run scan:tests

step "scan:private" "personal details in tracked files"
bun run scan:private

step "scrub" "fixture secret scan"
bun run scrub:check

step "tests" "unit + contract + integration"
bun test packages scripts apps/mobile --bail

step "coverage" "thresholds"
bun run coverage > .gate/coverage.log 2>&1
bun run coverage:check

step "mutation" "kill-rate critical modules"
bun run mutate:check

step "build:check" "bun build daemon entry"
bun run build:check

if [ "$FULL" = "1" ]; then
  step "e2e" "the whole daemon, start to finish"
  bun run e2e

  if [ -d packages/daemon/test/chaos ]; then
    step "chaos" "resilience suite"
    bun test packages/daemon/test/chaos --bail
  else
    step "chaos" "not yet present (phase 7)"
  fi
  if [ -d packages/daemon/test/perf ]; then
    step "perf" "budget regression suite"
    bun test packages/daemon/test/perf --bail
  else
    step "perf" "not yet present (phase 7)"
  fi
  if [ "${COCKPIT_SKIP_LIVE:-0}" = "1" ]; then
    echo "⚠ skipping live smoke (COCKPIT_SKIP_LIVE=1)"
  elif [ -f packages/daemon/src/doctor.ts ]; then
    step "live smoke" "cockpitd doctor"
    bun run packages/daemon/src/doctor.ts
  else
    step "live smoke" "doctor not yet present (phase 3)"
  fi
fi

echo
echo "✔ gate passed — commit allowed"
