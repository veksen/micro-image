#!/usr/bin/env bash
# Reruns the host-dependent measurements (CPU) on the current machine and writes them to
# raw/<label>/. Run from the repo root after `npm ci` and `npm run build:native -w micro-image-cache`.
# Usage: docs/research/2026-12-03-rust-pipeline/harness/run-host.sh <label>
set -euo pipefail
D=docs/research/2026-12-03-rust-pipeline
OUT=$D/raw/${1:?label}
mkdir -p "$OUT" "$D/scratch/out"
{ uname -a; (lscpu 2>/dev/null || sysctl -n machdep.cpu.brand_string) | head -20; node --version; } > "$OUT/host.txt"
(cd $D/harness/rbench && cargo build --release -q)
node $D/harness/node/prep.mjs > /dev/null
# per-stage CPU of the prototype's own code
# the path patch rewrites Cargo.lock's ravif entry, so the lockfile is put back afterwards
cp $D/harness/rbench/Cargo.lock $D/scratch/Cargo.lock.saved
(cd $D/harness/rbench && cargo build --release -q --features proto --target-dir ../../scratch/target-proto \
  --config 'patch.crates-io.ravif.path="../../../../../apps/cache/native/vendor/ravif"')
cp $D/scratch/Cargo.lock.saved $D/harness/rbench/Cargo.lock
for f in neom hero portrait; do for w in 400 1200; do for fmt in avif jpeg png; do
  echo "$f ${w}w $fmt | $($D/scratch/target-proto/release/rbench stages $D/scratch/inputs/$f.jpg image/$fmt $w 3)"
done; done; done > "$OUT/stages.txt"
# sharp's decode+resize and encode for the same requests
for f in neom hero portrait; do for w in 400 1200; do
  echo "$f ${w}w sharp decode+resize $(node $D/harness/node/resize.mjs $D/scratch/inputs/$f.jpg $w 3)"
  for fmt in avif jpeg png; do
    case $fmt in
      avif) o='{"quality":50,"effort":3,"chromaSubsampling":"4:2:0"}' ;;
      jpeg) o='{"mozjpeg":true,"optimiseScans":false,"quality":75}' ;;
      png) o='{"adaptiveFiltering":true}' ;;
    esac
    echo "$f ${w}w sharp encode $fmt $(node $D/harness/node/enc.mjs $D/scratch/refs/${f}_$w.png $fmt "$o" 3 $D/scratch/out/s.$fmt)"
  done
done; done > "$OUT/sharp-stages.txt"
# JPEG decode + resize options: CPU and fidelity against the neutral reference
B=$D/harness/rbench/target/release/rbench
for f in neom hero portrait; do for w in 400 1200; do
  dims=$($B jpeg $D/scratch/inputs/$f.jpg $w jdfull 1 $D/scratch/out/d.png | cut -d' ' -f1)
  node $D/harness/node/neutral-ref.mjs $D/scratch/inputs/$f.jpg ${dims%x*} ${dims#*x} $D/scratch/out/nref.png
  line="$f ${w}w ($dims):"
  for m in jdscaled jdscaled2x jdfull zune; do
    o=$($B jpeg $D/scratch/inputs/$f.jpg $w $m 3 $D/scratch/out/d_$m.png)
    line="$line | $m $(echo $o | cut -d' ' -f2) ms $($B metric $D/scratch/out/nref.png $D/scratch/out/d_$m.png | cut -d' ' -f1)"
  done
  echo "$line"
done; done > "$OUT/decode-fidelity.txt"
# end to end through compress()
(cd apps/cache && npx vite-node ../../$D/harness/node/e2e.mts) > "$OUT/e2e.txt"
echo "wrote $OUT"
