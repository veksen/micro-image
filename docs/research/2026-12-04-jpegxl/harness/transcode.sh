#!/usr/bin/env bash
# Lossless JPEG -> JPEG XL recompression (cjxl's default for JPEG input) of every JPEG in the
# corpus, checked for a bit-exact round trip with djxl. Bytes only. Run from the repo root:
#   docs/research/2026-12-04-jpegxl/harness/transcode.sh <corpus-dir> > docs/research/2026-12-04-jpegxl/raw/transcode.tsv
set -euo pipefail
out="$(dirname "$0")/../scratch/transcode"
mkdir -p "$out"
printf 'image\tjpeg_bytes\tjxl_bytes\tratio\troundtrip\n'
for f in "$1"/*.jpg; do
  n=$(basename "$f" .jpg)
  cjxl "$f" "$out/$n.jxl" --lossless_jpeg=1 --quiet
  djxl "$out/$n.jxl" "$out/$n.roundtrip.jpg" --quiet
  if cmp -s "$f" "$out/$n.roundtrip.jpg"; then rt=identical; else rt=differs; fi
  a=$(stat -f %z "$f"); b=$(stat -f %z "$out/$n.jxl")
  printf '%s\t%s\t%s\t%s\t%s\n' "$n" "$a" "$b" "$(echo "scale=3; $b/$a" | bc)" "$rt"
done
