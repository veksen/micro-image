# Rust image pipeline: crate audit (source-verified)

Date: 2026-12-03. Every claim cites the crate tarball from crates.io, unpacked under
`.context/rust-pipeline/audit/src/<crate>-<ver>/`. Paths below are relative to that directory, with these exceptions:

- `zune-core-0.5.4` and `v_frame-0.3.9` are in `~/.cargo/registry/src/index.crates.io-*/`.
- The zune-jpeg `dev` files are in `audit/git/`.
- avif-serialize 0.8.9 is in `audit/src2/`.
  Versions, owners and licences come from `https://crates.io/api/v1/crates/<name>`, saved in
  `audit/meta/`. Fuzz checks use the GitHub contents and recursive-tree APIs.

Status key: **VERIFIED** means I read it in source or ran it. **NOT FOUND** means I searched the
source and it is absent. **UNCHECKED** means I did not verify it.

---

## Q1. JPEG DCT-domain scaled decode (1/2, 1/4, 1/8)

| Crate (version)                                                   | Scaled decode                                                      | Pure Rust            | Status                |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------- | --------------------- |
| `zune-jpeg` 0.5.15 (latest stable), 0.5.16-rc3 (latest published) | **No**                                                             | Yes                  | NOT FOUND             |
| `zune-jpeg` git `dev` @ 4196b0ab (unreleased 0.5.16-rc4)          | **Yes**: 1/8, 1/4, 3/8, 1/2, 5/8, 3/4, 7/8                         | Yes                  | VERIFIED (unreleased) |
| `zenjpeg` 0.8.4                                                   | **No**                                                             | Yes                  | NOT FOUND             |
| `jpeg-decoder` 0.3.2                                              | **Yes**: 1/8, 1/4, 1/2                                             | Yes                  | VERIFIED              |
| `turbojpeg` 1.5.1                                                 | **Yes**: any factor libjpeg-turbo reports, including 1/2, 1/4, 1/8 | No (C libjpeg-turbo) | VERIFIED              |
| `mozjpeg` 0.10.13                                                 | **Yes**: `scale_num`/8, where `scale_num` is 1..16                 | No (C mozjpeg)       | VERIFIED              |

- **zune-jpeg 0.5.15 / 0.5.16-rc3: no scaled decode.**
  - The public `JpegDecoder` API has `decode`, `decode_into`, `decode_headers`, `set_options`,
    `info` and the like, with no scale method (`src/decoder.rs`).
  - Of the `jpeg_*` options, the decoder reads only `jpeg_get_max_scans` and `jpeg_get_out_colorspace`.
  - A grep for `jpeg_get_scale|JpegScale` over both published versions returns nothing.
  - The 4x4 and 1x1 IDCTs are sparse-coefficient fast paths, not reduced-size output.
    - The contract says "Only the first 4x4 block of coefficients are non-zero" (`src/idct.rs:81-85`).
    - `idct_int_1x1` fills a full 8x8 output block (`src/idct/scalar.rs:31-39`, `out_vector[..8].fill(coeff)` ×8).
  - **Unreleased.** `zune-core` 0.5.4 (2026-11-29) adds `enum JpegScale { Half, Quarter, Eighth, ThreeEighths, … }` and `DecoderOptions::jpeg_set_scale` (`zune-core-0.5.4/src/options/decoder.rs:17-33, 512`).
    - zune-jpeg consumes it only on the `dev` branch: commit 1194b07d, 2026-11-23, "feat(jpeg): configure packed reduced output via DecoderOptions".
    - In `dev`, `decoder.rs:3748-3751` calls `decode_scaled_into`. The new `scaled.rs` uses reduced IDCTs `idct_scaled_1x1..7x7` (`scaled.rs:19-21, 197-203`).
    - Those IDCTs are scalar only: they are imported from `idct::scalar`.
    - The scale applies to packed output only. It does not apply to raw component output or scanline sessions (`zune-core-0.5.4/src/options/decoder.rs:508-511`, dev `decoder.rs:756`).
    - Copies are in `audit/git/zune-jpeg-dev-{decoder,scaled}.rs`.
    - No published crate version contains it.
- **zenjpeg 0.8.4: no scaled decode.**
  - The `DecodeConfig` builder exposes `output_format`, `chroma_upsampling`, `idct_method`, `deblock`, `crop`, `max_pixels`, `auto_orient`, `num_threads` and so on, with no scale (`src/decode/mod.rs:201-637`).
  - `IdctMethod` is `Jpegli | Libjpeg`, and both are full 8x8 (`src/decode/config.rs:119-134`).
  - `idct_int_4x4` is the same sparse fast path: "only top-left 4x4 non-zero" (`src/decode/idct_int.rs:459-462`).
  - The `layout` feature's resize path is a full decode followed by a `zenresize` resample (`src/layout/lossy.rs:1-3, 114-124`). It does not work in the DCT domain.
  - It is pure Rust: `#![forbid(unsafe_code)]` at `src/lib.rs:1`, with no `-sys` dependency.
- **jpeg-decoder 0.3.2: `Decoder::scale(requested_width, requested_height)` exists** (`src/decoder.rs:278-290`).
  - `choose_idct_size` picks the smallest of 1/8, 2/8, 4/8 or 8/8 at which _either_ axis is ≥ the request (`src/idct.rs:14-27`). For fit-inside this is correct. For cover/fill it can undersize the other axis.
  - Dedicated reduced IDCTs exist: `dequantize_and_idct_block_{4x4,2x2,1x1}` (`src/idct.rs:205-235, 456, 519, 555`).
  - Unsafe code is denied by `#![deny(unsafe_code)]` (`src/lib.rs:30`).
  - Maintenance: the last release and the last repo push were both 2025-06-21. `image` 0.25 uses `zune-jpeg` instead (`image-0.25.10/Cargo.toml:231`).
- **turbojpeg 1.5.1: `Decompressor::set_scaling_factor(ScalingFactor)` exists** (`src/decompress.rs:242-251`).
  - It calls `tj3SetScalingFactor` (`src/handle.rs:37-38`).
  - Built-in constants are `ONE_HALF`, `ONE_QUARTER` and `ONE_EIGHTH` (`src/decompress.rs:67-77`).
  - `supported_scaling_factors()` wraps `tj3GetScalingFactors` (`src/decompress.rs:456-463`).
  - It links C libjpeg-turbo through `turbojpeg-sys`. The defaults enable both its `cmake` and `pkg-config` features (`Cargo.toml:101-129`). How the build picks between them, in `turbojpeg-sys`, is UNCHECKED.
- **mozjpeg 0.10.13: `Decompress::scale(numerator: u8)` exists.** It sets `cinfo.scale_num = numerator; scale_denom = 8` (`src/decompress.rs:428-437`, on `impl<R> Decompress<R>` at :230). The crate is a C binding through `mozjpeg-sys` (`Cargo.toml:73-76`).

## Q2. AVIF 4:2:0 encode

- **ravif 0.13.0 is 4:4:4 only. VERIFIED.**
  - Colour planes are hard-coded: `chroma_sampling: ChromaSampling::Cs444,` (`src/av1encoder.rs:414`). Alpha uses `Cs400` (`:431`).
  - `Cs420` appears nowhere in the crate. A grep of `src/` returns only lines 414, 431, 645 and 664.
  - The doc comment says: "Chroma subsampling is not supported, and it's a bad idea for AVIF anyway." (`:342`, `:367`).
  - `Av1EncodeConfig` is private (`:636`). `init_frame_3` writes U and V at full luma resolution (`:697-720`).
- **zenravif 0.1.3 supports 4:2:0. VERIFIED.**
  - It has `enum ChromaSubsampling { Yuv444 (default), Yuv420 }` (`src/av1encoder.rs:41-52`) and `Encoder::with_chroma_subsampling` (`:443`).
  - It maps `Yuv420` to `ChromaSampling::Cs420` (`:1139-1142`) and writes `set_chroma_subsampling((true,true))` into the container (`:1303-1304`).
  - Chroma is box-filtered to half resolution in `init_frame_3_420` (`:1789-1800`).
  - It rejects 4:2:0 combined with `ColorModel::RGB` / Identity matrix (`:848-855`, `:1117-1118`).
  - **Licence:** AGPL-3.0-only OR commercial. It depends on `zenrav1e`, not on `rav1e` (`Cargo.toml:110-112`). zenrav1e is also AGPL-3.0-only OR commercial. Its relationship to rav1e is UNCHECKED.
- **rav1e 0.8.1 accepts `Cs420`. VERIFIED.**
  - `EncoderConfig.chroma_sampling: ChromaSampling` (`src/api/config/encoder.rs:42`), and the default is `ChromaSampling::Cs420` (`:145`).
  - The enum is `v_frame::pixel::ChromaSampling { Cs420 (#[default]), Cs422, Cs444, Cs400 }` (`v_frame-0.3.9/src/pixel.rs:154-164`).
  - One constraint: when `color_description` is the sRGB triple (BT709 primaries, sRGB transfer, **Identity** matrix), anything but Cs444 returns `ColorConfigurationMismatch` (`src/api/config/mod.rs:393-402`, `src/api/color.rs:202-206`). YCbCr with a BT.601 or BT.709 matrix is unaffected.
- **A permissive 4:2:0 path exists in parts.** It would combine:
  - `rav1e` (BSD-2-Clause) with `Cs420`;
  - `avif-serialize` 0.8.9 (BSD-3-Clause, the version resolved in the lockfile), whose `Aviffy::set_chroma_subsampling((bool,bool))` is at `audit/src2/avif-serialize-0.8.9/src/lib.rs:390`;
  - our own RGB→YCbCr 4:2:0 conversion.

  Nobody has run this combination end to end. **UNCHECKED.**

- **rav1e aarch64 NEON assembly is built by default on aarch64-apple-darwin. VERIFIED.**
  - Source: rav1e's default features include `asm = ["nasm-rs","cc"]` (`Cargo.toml` `[features]`).
  - Source: `build.rs:255-265` runs `if arch == "aarch64" { println!("cargo:rustc-cfg=asm_neon"); build_asm_files() }`.
  - Source: `build_asm_files` (`build.rs:196-245`) compiles `src/arm/64/*.S` through `cc`.
  - Source: ravif's default features include `asm = ["rav1e/asm"]`, while ravif itself depends on rav1e with `default-features = false` (`ravif-0.13.0/Cargo.toml:77-79`).
  - Empirical: `cargo build -p ravif` on this arm64 Mac (rustc 1.98.0) emitted `cargo:rustc-cfg=asm_neon` and `cargo:rustc-link-lib=static=rav1e-aarch64`, and produced `target/debug/build/rav1e-*/out/librav1e-aarch64.a`.
  - Caveat: this assembles `.S` files with the system C toolchain, so "ravif with default features" is not strictly pure Rust on aarch64.

## Q3. WebP lossy encode

- **image-webp 0.2.5 has a lossy VP8 encoder, but it is rudimentary. VERIFIED.**
  - 0.2.5 was released 2026-12-02.
  - `EncoderParams { use_predictor_transform, use_lossy: bool, lossy_quality: u8 (0-100, default 95) }` is at `src/lossless/encoder/mod.rs:121-138` and re-exported at `src/lib.rs:14`. `use_lossy` defaults to `false`.
  - `WebPEncoder::encode` calls `encode_frame_lossy(..., lossy_quality)` and writes a `VP8 ` chunk (`src/encoder.rs:183-194`).
  - **Quality caveats from source:**
    - Every macroblock uses DC luma and DC chroma prediction, with no mode search (`src/lossy/encoder.rs:701-712`).
    - The loop filter level is fixed at 63 and sharpness at 7 (`:743-744`).
    - Segments are disabled (`:761`).
    - A single quant index is derived linearly as `127 - q*127/100` (`:758`).
    - Token probability updates are a TODO (`:258`).
  - Expect much larger files than libwebp at q75. That is an inference from the code; I ran no benchmark.
- **zenwebp 0.4.6 has a lossy encoder with a quality parameter. VERIFIED.**
  - `LossyConfig { quality: f32 (default 75), method 0-6, sns_strength, filter_strength, filter_sharpness, segments 1-4, sharp_yuv, target_size, … }` is at `src/encoder/config.rs:47-70`. `with_quality` clamps to 0–100 (`:121-124`).
  - It has analysis, segment, trellis and mode-selection modules (`src/encoder/{analysis,trellis.rs,vp8/mode_selection.rs}`).
  - `#![forbid(unsafe_code)]` is at `src/lib.rs:114`.
  - **Licence:** AGPL-3.0-only OR commercial since 0.4.0. Versions 0.1.x–0.2.x were MIT OR Apache-2.0; 0.3.x was AGPL-3.0-or-later.

## Q4. Gaussian blur, pure Rust, sigma 1–50

- **libblur 0.24.0** (Apache-2.0 OR BSD-3-Clause):
  - **`gaussian_blur`** is a true, analytic separable Gaussian. Its doc says "O(R) complexity" (`src/gaussian/declaration.rs:213-232`).
    - `GaussianBlurParams::new_from_sigma` takes its kernel from `kernel_size_d` (`declaration.rs:84-88`). That is the OpenCV formula `((σ-0.8)/0.3+1)*2+1`, about 6.7σ (`src/gaussian/gaussian_util.rs:52-58`), so 331 taps at σ=50.
    - The default `ConvolutionMode::FixedPoint` notes "Estimated error not less than 1-2%" (`gaussian_hint.rs:32-41`).
    - Cost grows with sigma. VERIFIED.
  - **`gaussian_box_blur`** takes **sigma directly** through `CLTParameters { x_sigma, y_sigma }` (`src/box_filter/box_blur.rs:51-75`).
    - It runs three box passes sized by the Kovesi/Kutskir formula `create_box_gauss(sigma, 3)` (`:1420-1440`, `:1708-1710`, entry at `:1769`).
    - Each box pass is a running sum: add next, subtract previous (`:130-230`).
    - **Cost is constant per pixel, plus a per-row term proportional to radius for edge priming. It is effectively independent of sigma. VERIFIED from the loop, not from the doc comment.**
  - **`fast_gaussian` / `fast_gaussian_next`** use binomial (stack-blur-like) approximations with ring-buffer running sums. In the vertical pass, per-pixel work is constant and each column does `height + 2r` iterations (`src/fast_gaussian.rs:176-292`).
    - They take a **radius, not sigma**. The caps are 319 (`fast_gaussian.rs:853,863`) and 280 (`fast_gaussian_next.rs:935`).
    - **The radius↔sigma mapping is UNCHECKED**: I found no source relation. Do not assume these cover σ=50 at the right strength without calibration.
  - **`stack_blur`** also takes a radius, capped near 1449 (`src/stackblur/stack_blur.rs:209-216`). Same caveat.
  - IIR / recursive Gaussian (Deriche, Young–van Vliet): **NOT FOUND**. A whole-word, case-insensitive grep for `iir|deriche|recursive|young` over `src/` returns no matches.
  - FFT 2D convolution: `filter2d/filter_2d_fft.rs` exists. It is usable with a Gaussian kernel, but its performance is **UNCHECKED**.
- **image 0.25.10:**
  - `imageops::blur(sigma)` is a true Gaussian (`src/imageops/sample.rs:1030-1041`). Its kernel uses the same OpenCV formula, `kernel_size_from_sigma` (`:1238-1244`), and it works through an f32 transient image (`:1437`). Cost is O(σ) per pixel.
  - `imageops::fast_blur(sigma)` is a Kovesi 3-box approximation (`src/imageops/fast_blur.rs:6-21, 31-33`), sigma-independent in principle.
- **fastblur 0.1.1:** 3-box (Ivan Kutskir) only, RGB `[u8;3]` only (`src/blur.rs:3-12, 30`). It has 2 releases, the last in 2020. Not suitable.
- **Pick:** libblur `gaussian_box_blur`. It is sigma-native, its cost does not grow with σ, and the licence is permissive. For an exact match with libvips `gaussblur`, use `gaussian_blur`, which costs O(σ).

## Q5. GIF colour quantiser (permissive)

| Crate               | Licence (latest)     | Algorithm                                                                                                                                                                                       | Status                                |
| ------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| `color_quant` 2.0.0 | MIT (all versions)   | NeuQuant (`src/lib.rs:1-4`), `NeuQuant::new(samplefac, colors, pixels)` (`:137`), `#![forbid(unsafe_code)]` (`:71`)                                                                             | VERIFIED                              |
| `gif` 0.14.2        | MIT OR Apache-2.0    | Default feature `color_quant` (`Cargo.toml:36-44`). `Frame::from_rgba_speed(w,h,px,speed)` (`src/common.rs:215`) calls `NeuQuant::new(speed, 256, pixels)` when there are >256 colours (`:244`) | VERIFIED                              |
| `quantette` 0.6.0   | MIT OR Apache-2.0    | Wu (`src/quantize/wu/`) and k-means (`src/quantize/mod.rs:2-3`, feature `kmeans`), Floyd–Steinberg dither (`src/dither.rs:3, 28`). Default features pull in `image`                             | VERIFIED                              |
| `exoquant` 0.2.0    | MIT                  | Single 2016 release line, repo last pushed 2022                                                                                                                                                 | Licence VERIFIED. Algorithm UNCHECKED |
| `imagequant` 4.4.1  | **GPL-3.0-or-later** | —                                                                                                                                                                                               | VERIFIED                              |

- **imagequant licence history (crates.io per version):**
  - 2.3.3–2.5.1 were BSD-2-Clause, and **all are yanked**.
  - 2.7.0–2.10.0 were GPL-3.0, 2.11.0–3.1.0 GPL-3.0+, and 4.x GPL-3.0-or-later.
  - No non-yanked permissive version exists.
- **Pick:** `quantette` (Wu + k-means + dithering) for quality, or `gif`'s built-in NeuQuant for zero extra dependencies.

## Q6. ICC: moxcms 0.9.2 (BSD-3-Clause OR Apache-2.0)

- **Profile versions: VERIFIED.** It parses v2.0–v4.4: `ProfileVersion::{V2_0..V2_4, V4_0..V4_4}` (`src/profile.rs:74-84`).
- **Intents: VERIFIED.** `RenderingIntent { Perceptual (default), RelativeColorimetric, Saturation, AbsoluteColorimetric }` (`profile.rs:596-602`), passed as `TransformOptions.rendering_intent` (`src/transform.rs:76-77`).
- **Matrix/TRC RGB → sRGB: VERIFIED.**
  - It takes the matrix-shaper path when both profiles are RGB/XYZ matrix-shapers (`transform.rs:801-806`; `is_matrix_shaper` at `:395-403`).
  - If the profile also carries A2B/B2A LUTs, the LUT path takes precedence (`:815-820`).
  - The matrix path ignores intent: `transform_matrix(&self, dest)` has no intent parameter (`profile.rs:1375`). Perceptual and relative therefore give identical results for matrix profiles, which matches ICC behaviour.
- **LUT-based A2B profiles (lut8, lut16, mAB) to sRGB: VERIFIED in source; no runtime test.**
  - The 3-channel→3-channel branch is at `src/conversions/lut_transforms.rs:822`. The default (non-`any_to_any`) path builds a 33³ grid from `Lut` via `create_lut3x3` or from mAB via `prepare_mab_3x3` (`:925-940`), then applies v2↔v4 Lab PCS fixups (`:947`, `:961`).
  - Intent selection picks A2B0/A2B1/A2B2 and falls back to A2B0 when the intent's tag is missing, citing ICC.1:2022 §8.10.2c (`transform.rs:1212-1221`).
  - Black-point compensation hooks exist (`lut_transforms.rs:484-485, 563`).
- **CMYK/Color4 → RGB/Lab is supported** through the LUT path (`lut_transforms.rs:572-582`; dispatch at `transform.rs:1140-1157`).
- **Not supported:**
  - `mpet` (multiProcessElement) tags: the tag type is recognised (`src/tag.rs:216`), but `read_lut_tag` returns `None` for anything that is not lut8/lut16/mAB/mBA (`src/reader.rs:670-690`).
  - D2Bx/B2Dx tags: only A2B0–2 are mapped (`tag.rs:93-98`).
  - Profiles relying on mpet or D2B therefore fail or fall back.
  - `create_transform_8bit` documents "Only 8 bit is supported" for that entry point (`transform.rs:1179-1181`). Other bit depths have their own constructors.
- **Runtime correctness against lcms2 on real v2/v4 profiles: UNCHECKED.**

## Q7. Licences

| Crate             | Latest  | Licence                                           | Note                                                                                             |
| ----------------- | ------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| zune-jpeg         | 0.5.15  | MIT OR Apache-2.0 OR Zlib                         |                                                                                                  |
| zenjpeg           | 0.8.4   | **AGPL-3.0-only OR LicenseRef-Imazen-Commercial** |                                                                                                  |
| jpeg-decoder      | 0.3.2   | MIT OR Apache-2.0                                 |                                                                                                  |
| turbojpeg         | 1.5.1   | Unlicense OR MIT                                  | Links C libjpeg-turbo (BSD-style/IJG/zlib), UNCHECKED                                            |
| mozjpeg           | 0.10.13 | **IJG**                                           | Permissive, with an attribution clause                                                           |
| mozjpeg-rs        | 0.9.2   | BSD-3-Clause                                      | Pure Rust when `mozjpeg-sys-config` is off (`src/lib.rs:125`). Has trellis (`src/encode.rs:572`) |
| ravif             | 0.13.0  | BSD-3-Clause                                      |                                                                                                  |
| zenravif          | 0.1.3   | **AGPL-3.0-only OR commercial**                   |                                                                                                  |
| rav1e             | 0.8.1   | BSD-2-Clause                                      |                                                                                                  |
| rav1d             | 1.1.0   | BSD-2-Clause                                      | 0.1.0 (2019) was an MIT placeholder                                                              |
| zenavif           | 0.1.6   | **AGPL-3.0-only OR commercial**                   |                                                                                                  |
| image-webp        | 0.2.5   | MIT OR Apache-2.0                                 |                                                                                                  |
| zenwebp           | 0.4.6   | **AGPL-3.0-only OR commercial**                   | 0.1–0.2 were MIT OR Apache-2.0                                                                   |
| moxcms            | 0.9.2   | BSD-3-Clause OR Apache-2.0                        |                                                                                                  |
| fast_image_resize | 6.2.0   | MIT OR Apache-2.0                                 |                                                                                                  |
| pic-scale         | 0.7.14  | BSD-3-Clause OR Apache-2.0                        |                                                                                                  |
| png               | 0.18.1  | MIT OR Apache-2.0                                 |                                                                                                  |
| gif               | 0.14.2  | MIT OR Apache-2.0                                 |                                                                                                  |
| libblur           | 0.24.0  | Apache-2.0 OR BSD-3-Clause                        |                                                                                                  |
| fastblur          | 0.1.1   | MIT                                               |                                                                                                  |
| image             | 0.25.10 | MIT OR Apache-2.0                                 |                                                                                                  |
| color_quant       | 2.0.0   | MIT                                               |                                                                                                  |
| quantette         | 0.6.0   | MIT OR Apache-2.0                                 |                                                                                                  |
| exoquant          | 0.2.0   | MIT                                               |                                                                                                  |
| imagequant        | 4.4.1   | **GPL-3.0-or-later**                              |                                                                                                  |
| avif-serialize    | 0.8.9   | BSD-3-Clause                                      |                                                                                                  |

**Resolved tree.** The throwaway project is `audit/treeproj/`. It depends on zune-jpeg 0.5.15, png 0.18.1, gif 0.14.2, image-webp 0.2.5, fast_image_resize 6.2.0, moxcms 0.9.2, ravif 0.13.0 (default features), libblur 0.24.0, quantette 0.6.0 (no defaults, `threads,kmeans`), color_quant 2.0.0 and mozjpeg-rs 0.9.2. `cargo metadata` resolved it for **all targets**, giving 146 packages including the root, so 145 dependencies (`audit/meta/treeproj-metadata.json`).

- **No GPL, LGPL-only, MPL or unknown licence appears in the tree. VERIFIED.**
- The tree has 20 distinct licence strings, plus the root's `None`. Every one is permissive or offers a permissive alternative.
- The only entries mentioning copyleft or less-common terms:
  - `r-efi` 5.3.0/6.0.0: `MIT OR Apache-2.0 OR LGPL-2.1-or-later`. It is pulled in through getrandom on UEFI targets only, and MIT is selectable.
  - `libfuzzer-sys` 0.4.13: `(MIT OR Apache-2.0) AND NCSA`. NCSA is permissive. It is pulled in by rav1e under `cfg(fuzzing)` only (`rav1e-0.8.1/Cargo.toml:323-324`).
  - `unicode-ident`: `(MIT OR Apache-2.0) AND Unicode-3.0`.
  - `imgref`: `CC0-1.0 OR Apache-2.0`.
- **Build-time C dependency:** `cc` and `nasm-rs` come in through `rav1e/asm` (`cargo tree -e build`). On aarch64 only `cc` assembles `.S` files. On x86_64 `nasm` is required unless the `asm` feature is disabled.

## Q8. Maturity

Release counts include yanked versions. "Owners" lists crates.io users (u) and teams (t). Fuzz status was checked with the GitHub contents API at the repo root, and with the recursive tree API (not truncated) where the root had none.

| Crate             | First release                                      | Releases | Owners             | Fuzz targets in repo                                                                                      |
| ----------------- | -------------------------------------------------- | -------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| zune-jpeg         | 2022-05-09                                         | 60       | 1u (etemesi254)    | Yes: `crates/zune-jpeg/fuzz/fuzz_targets/` (4: decode_apis, decode_buffer, decode_incremental, fuzz_idct) |
| zenjpeg           | 2025-12-27                                         | 15       | 1u + 1t (imazen)   | Yes: `zenjpeg/fuzz/fuzz_targets/` (18)                                                                    |
| jpeg-decoder      | 2016-02-13                                         | 33       | 2u + 1t (image-rs) | Yes: `fuzz/`, `fuzz-afl/`                                                                                 |
| turbojpeg         | 2021-05-02                                         | 29       | 1u                 | No                                                                                                        |
| mozjpeg           | 2018-04-04                                         | 43       | 1u (kornelski)     | No                                                                                                        |
| mozjpeg-rs        | 2025-12-29                                         | 17       | 1u + 1t (imazen)   | No                                                                                                        |
| ravif             | 2020-09-14                                         | 37       | 1u (kornelski)     | No (`kornelski/cavif-rs`)                                                                                 |
| zenravif          | 2026-03-30                                         | 3        | 1u                 | No (`imazen/cavif-rs`)                                                                                    |
| rav1e             | 2019-11-09                                         | 27       | 1u                 | Yes: `fuzz/`                                                                                              |
| rav1d             | 2019-06-06 (placeholder; real 1.0.0 on 2024-07-19) | 3        | 2u                 | No                                                                                                        |
| zenavif           | 2026-03-30                                         | 8        | 1u                 | Yes: `fuzz/`                                                                                              |
| image-webp        | 2024-02-04                                         | 10       | 1u (fintelia)      | Yes: `fuzz/`                                                                                              |
| zenwebp           | 2026-01-24                                         | 13       | 1u + 1t            | Yes: `fuzz/`                                                                                              |
| moxcms            | 2025-02-26                                         | 37       | 1u (awxkee)        | Yes: `fuzz/`                                                                                              |
| fast_image_resize | 2021-07-31                                         | 60       | 1u                 | No                                                                                                        |
| pic-scale         | 2024-06-05                                         | 91       | 1u (awxkee)        | Yes: `fuzz/`                                                                                              |
| png               | 2015-05-26                                         | 61       | 2u + 1t (image-rs) | Yes: `fuzz/`                                                                                              |
| gif               | 2015-05-29                                         | 29       | 2u + 1t (image-rs) | Yes: `fuzz/`                                                                                              |
| libblur           | 2024-04-23                                         | 68       | 1u (awxkee)        | Yes: `fuzz/`                                                                                              |
| fastblur          | 2017-09-15                                         | 2        | 1u                 | No                                                                                                        |
| image             | 2014-11-20                                         | 118      | 3u + 1t (image-rs) | Yes: `fuzz/`, `fuzz-afl/`                                                                                 |
| color_quant       | 2015-05-29                                         | 4        | 2u + 1t (image-rs) | No                                                                                                        |
| quantette         | 2023-10-25                                         | 8        | 1u                 | No                                                                                                        |
| exoquant          | 2016-09-04                                         | 2        | 1u                 | No (repo last pushed 2022)                                                                                |
| imagequant        | 2015-03-02                                         | 57       | 1u (kornelski)     | No                                                                                                        |

Not checked: whether any of these crates run in OSS-Fuzz or continuous fuzzing CI, and the fuzzing status of the C libraries behind turbojpeg and mozjpeg.
