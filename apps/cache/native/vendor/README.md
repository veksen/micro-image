# Vendored crates

## ravif 0.13.0

ravif 0.13.0 from crates.io (BSD-3-Clause, `ravif/LICENSE`), with two changes, both in
`ravif/src/av1encoder.rs` and each marked `VENDORED`:

1. **Loop-filter fix.** The `low_quality` and `high_quality` comparisons in
   `SpeedTweaks::from_my_preset` are flipped.
   - As published, they turn loop restoration and CDEF on above quality 55. The code's own
     comments say those filters hardly help there.
   - The fix cuts AVIF encode CPU to 0.65× (0.61–0.68×) at matched SSIMULACRA2, and files come out
     0.8% smaller.
   - Reported upstream as https://github.com/kornelski/cavif-rs/issues/115.
2. **4:2:0 output.** `Encoder::with_chroma_420` encodes colour with 2×2 chroma subsampling.
   - ravif hardcodes 4:4:4, although rav1e supports 4:2:0.
   - At matched SSIMULACRA2, 4:2:0 was 3.6% smaller than 4:4:4 for 0.82× the CPU.
   - This change is not upstream and is not reported.

The measurements are in docs/research/2026-12-03-rust-pipeline.

The proxy builds ravif without its `threading` feature (see `../Cargo.toml`).

This copy can go only once a ravif release has both the fix and a 4:2:0 option. Until then,
deleting it breaks the build: `src/lib.rs` calls `with_chroma_420`. Dropping that call instead
would silently return AVIF to 4:4:4.
