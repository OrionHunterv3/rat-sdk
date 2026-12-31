#!/usr/bin/env bash
# Every safe that `npx rat-sdk new --with` can make: builds it, tests it and makes its client.
# starter/safes.sh PART OF, such as 1 of 2. SDK=1 uses this repository's library.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
part=${1:-1} of=${2:-1} n=0 work="$(mktemp -d)"
cd "$work"
for f in "" friends; do for h in "" heir; do for l in "" limit; do for k in "" lock; do
  with=$(echo $f $h $l $k | tr ' ' ,)
  n=$((n + 1))
  [ -n "$with" ] && [ $((n % of)) = $((part % of)) ] || continue
  rm -rf next && mkdir next && (cd next && node "$here/npm/new.js" new safe --with "$with" > /dev/null)
  if [ -d safe ]; then rm -rf safe/src safe/test.js && cp -R next/safe/src next/safe/test.js safe/ && touch safe/src/*
  else
    cp -R next/safe . && (cd safe && npm install --no-audit --no-fund > /dev/null)
    [ -z "${SDK:-}" ] || printf '[patch.crates-io]\nrat-sdk = { path = "%s/sdk" }\nrat-build = { path = "%s/rat-build" }\n' "$here/.." "$here/.." >> safe/Cargo.toml
  fi
  cd safe
  rm -rf target/deploy client.ts
  npm test > ../log 2>&1 || { echo "FAILED $with"; tail -60 ../log; exit 1; }
  ! grep -E "^warning: (unused|variable|constant|function)" -A4 ../log || { echo "WARNINGS $with"; exit 1; }
  node "$here/npm/new.js" client src/lib.rt client.ts > /dev/null
  echo "$with: $(grep -oE 'pass [0-9]+' ../log), $(wc -c < target/deploy/safe.so | tr -d ' ') bytes"
  cd ..
done; done; done; done
rm -rf "$work"
