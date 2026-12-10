#!/usr/bin/env bash
# avifenc.sh <ref.png> <quality> <out.avif> [aom key=value ...]
# libaom through avifenc at sharp's shipped settings (speed 6, 4:2:0, 8-bit, one thread),
# tune=iq first so later key=value pairs override what it set. Prints the output size.
set -euo pipefail
ref=$1 q=$2 out=$3; shift 3
args=(-a tune=iq)
for kv in "$@"; do args+=(-a "$kv"); done
avifenc -s 6 -j 1 -y 420 -d 8 -q "$q" "${args[@]}" "$ref" "$out" > /dev/null
stat -f%z "$out" 2>/dev/null || stat -c%s "$out"
