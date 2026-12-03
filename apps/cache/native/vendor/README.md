# Vendored crates

## ravif 0.13.0

ravif 0.13.0 from crates.io (BSD-3-Clause, `ravif/LICENSE`), with one change in
`ravif/src/av1encoder.rs`: the `low_quality` and `high_quality` comparisons in
`SpeedTweaks::from_my_preset` are flipped. As published, they turn loop restoration and CDEF on
above quality 55, where the code's own comments say those filters hardly help.

The fix cuts AVIF encode CPU to 0.65× (0.61–0.68×) at matched SSIMULACRA2, and files come out
0.8% smaller. The measurement is in docs/research/2026-12-03-rust-pipeline ("Experiment: ravif's
loop-filter settings").

Reported upstream as https://github.com/kornelski/cavif-rs/issues/115. Delete this copy and the
`[patch.crates-io]` entry in `../Cargo.toml` once a ravif release includes the fix.
