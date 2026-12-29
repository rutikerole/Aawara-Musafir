#!/bin/sh
# Every check, in parallel where one does not need the other. Own build and ports, so several can run side by side.
# sh scripts/check.sh [name] [port] [extra playwright arguments]
name=${1:-check}; port=${2:-4600}; [ $# -gt 0 ] && shift; [ $# -gt 0 ] && shift
log=.cache/check-$name; mkdir -p "$log"; fail=0
npx tsc --noEmit >"$log/types" 2>&1 & a=$!
npx biome check . --diagnostic-level=error >"$log/lint" 2>&1 & b=$!
npx vitest run >"$log/unit" 2>&1 & c=$!
npx vite build --outDir "dist-$name" --emptyOutDir >"$log/build" 2>&1 & d=$!
wait $a && echo "types   ok" || { echo "types   FAILED"; head -8 "$log/types"; fail=1; }
wait $b && echo "lint    ok" || { echo "lint    FAILED"; grep -E "×|┃|lint/" "$log/lint" | head -8; fail=1; }
wait $c && echo "unit    $(grep -E ' Tests ' "$log/unit")" || { echo "unit    FAILED"; grep -E "×|Error|^\+ |Tests " "$log/unit" | head -30; fail=1; }
wait $d && echo "build   ok" || { echo "build   FAILED"; tail -5 "$log/build"; exit 1; }
for n in 1 2; do
  AW_DIST="dist-$name" AW_PORT=$((port + n * 10)) npx playwright test --workers=2 --shard=$n/2 "$@" >"$log/e2e$n" 2>&1 & eval "e$n=$!"
done
for n in 1 2; do
  eval "wait \$e$n" && echo "browser $n/2 $(grep -E ' passed' "$log/e2e$n")" || { echo "browser $n/2 FAILED"; grep -vE "^ *✓|^$" "$log/e2e$n" | cut -c1-200 | tail -40; fail=1; }
done
exit $fail
