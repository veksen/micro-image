---
"@micro-image/image": patch
---

Document the blur range the micro-image proxy accepts.

The proxy now rounds `blur` to a whole number and clamps it to 1 to 50. It used to accept up to
1000, and a large radius on a full-size source cost minutes of CPU per request. `<Image>` asks
for 5, so its output does not change.

npm always ships `README.md`, so this patch exists to publish the corrected file.
