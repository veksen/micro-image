#!/bin/sh
# Requests every URL from urls.mts twice per Accept header on each ipx server.
# Output: port | label | accept | status content-type bytes | vary
cd "$(dirname "$0")/../../../.."
for port in 3401 3402 3403 3404; do
  node_modules/.bin/tsx docs/research/2026-12-03-ipx-format-quality/harness/urls.mts "http://127.0.0.1:$port" |
    while IFS="$(printf '\t')" read -r label u; do
      for accept in "image/avif,image/webp,*/*" "image/webp,*/*" "image/jpeg,*/*"; do
        a=$(curl -s -o /dev/null -D /tmp/ipx-h -w "%{http_code} %{content_type} %{size_download}" -H "Accept: $accept" "$u")
        b=$(curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}" -H "Accept: $accept" "$u")
        [ "$a" = "$b" ] || a="$a MISMATCH($b)"
        vary=$(grep -i '^vary:' /tmp/ipx-h | tr -d '\r' | cut -d' ' -f2-)
        echo "$port | $label | ${accept%%,*} | $a | vary=${vary:-none}"
      done
    done
done
