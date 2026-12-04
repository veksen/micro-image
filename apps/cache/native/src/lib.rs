//! Prototype: the proxy's `compress()` rebuilt on Rust crates, loaded into Node as an addon.
//!
//! Same contract as `compress()` in `src/server.ts`: decode, convert the embedded ICC
//! profile to sRGB, fit inside `width` x 4096 without enlarging, optionally blur, encode.
//! Anything this prototype cannot do is refused with an error, and the caller hands the
//! request to sharp: WebP and GIF output (no permissive Rust encoder), inputs it does not
//! decode, and inputs over `MAX_PIXELS`. A panic is caught and refused the same way, so it
//! never unwinds into Node. Crate choices and their measured gaps:
//! docs/research/2026-12-03-rust-pipeline.

use napi::bindgen_prelude::{AsyncTask, Buffer};
use napi::{Env, Error, Result, Status, Task};
use napi_derive::napi;

/// Mirrors `maxWidth` / `maxHeight` in src/server.ts.
const MAX_SIDE: u32 = 4096;
/// Mirrors `defaultQuality` and `avifQuality` in src/server.ts.
const DEFAULT_QUALITY: u32 = 75;
const DEFAULT_AVIF_QUALITY: u32 = 50;
/// ravif's quality scale is not libaom's. Encoding 4:2:0, ravif matches the SSIMULACRA2 of
/// sharp's q50 at q67–q78 across the research references (median q72), so q50 maps to q72.
/// Only that point is calibrated: the offset tapers to 0 at q100 and grows to 44 at q0, so
/// the mapping stays monotonic and only q100 reaches ravif's q100.
const RAVIF_QUALITY_OFFSET_AT_50: f32 = 22.0;
/// The whole frame is decoded in memory (libvips streams it), so larger inputs go to sharp,
/// which also enforces its own 268 MP `limitInputPixels`. 40 MP is 160 MB of RGBA.
const MAX_PIXELS: u64 = 40_000_000;
/// rav1e speed 8: speed 6 is 0.2–3.4% smaller for 1.2–1.3x the CPU.
const RAVIF_SPEED: u8 = 8;

#[napi(object)]
pub struct CompressOptions {
    /// The mime to encode to.
    pub content_type: Option<String>,
    pub width: Option<u32>,
    pub blur: Option<f64>,
    pub quality: Option<u32>,
    /// The embedded profile's conversion to sRGB is a measured no-op, so skip it.
    pub no_op_profile: Option<bool>,
}

pub struct CompressTask {
    input: Vec<u8>,
    options: Options,
}

struct Options {
    content_type: String,
    width: u32,
    blur: Option<f32>,
    quality: Option<u32>,
    no_op_profile: bool,
}

impl Task for CompressTask {
    type Output = Vec<u8>;
    type JsValue = Buffer;

    fn compute(&mut self) -> Result<Vec<u8>> {
        // napi's thread-pool callback cannot unwind: a panic would abort the process.
        let run = std::panic::AssertUnwindSafe(|| compress_bytes(&self.input, &self.options));
        match std::panic::catch_unwind(run) {
            Ok(result) => result.map_err(|e| Error::new(Status::GenericFailure, e)),
            Err(_) => Err(Error::new(Status::GenericFailure, "panic in the Rust engine".to_string())),
        }
    }

    fn resolve(&mut self, _env: Env, output: Vec<u8>) -> Result<Buffer> {
        Ok(output.into())
    }
}

/// Runs on the libuv thread pool, so the event loop stays free while it encodes.
#[napi]
pub fn compress(input: Buffer, options: CompressOptions) -> AsyncTask<CompressTask> {
    AsyncTask::new(CompressTask {
        input: input.to_vec(),
        options: Options {
            content_type: options.content_type.unwrap_or_else(|| "image/jpeg".into()),
            width: options.width.unwrap_or(MAX_SIDE).clamp(1, MAX_SIDE),
            blur: options.blur.map(|b| b as f32),
            quality: options.quality,
            no_op_profile: options.no_op_profile.unwrap_or(false),
        },
    })
}

/// 8-bit pixels, 3 (RGB) or 4 (RGBA) channels, rows packed.
struct Pixels {
    width: u32,
    height: u32,
    channels: usize,
    data: Vec<u8>,
}

type Res<T> = std::result::Result<T, String>;

fn unsupported(what: impl std::fmt::Display) -> String {
    format!("unsupported: {what}")
}

fn compress_bytes(input: &[u8], o: &Options) -> Res<Vec<u8>> {
    let encode: fn(&Pixels, &Options) -> Res<Vec<u8>> = match o.content_type.as_str() {
        "image/avif" => encode_avif,
        "image/png" => encode_png,
        "image/jpeg" | "image/jpg" => encode_jpeg,
        other => return Err(unsupported(format!("output {other}"))),
    };
    let (mut px, icc) = decode(input)?;
    if let Some(icc) = icc.filter(|_| !o.no_op_profile) {
        to_srgb(&mut px, &icc)?;
    }
    let mut px = fit_inside(px, o.width, MAX_SIDE)?;
    if let Some(sigma) = o.blur {
        blur(&mut px, sigma)?;
    }
    encode(&px, o)
}

// ---- decode ------------------------------------------------------------------------

/// Picks the decoder from the leading bytes. A wrong guess only costs a decode error,
/// which hands the request to sharp.
fn decode(input: &[u8]) -> Res<(Pixels, Option<Vec<u8>>)> {
    match input {
        // ITU-T T.81 (JPEG) B.1.1.3: SOI is FF D8; the next marker starts with FF.
        [0xFF, 0xD8, 0xFF, ..] => decode_jpeg(input),
        // PNG (W3C, 3rd ed.) section 5.2: the 8-byte signature starts 89 50 4E 47.
        [0x89, b'P', b'N', b'G', ..] => decode_png(input),
        // RFC 9649 (WebP) section 2.4: "RIFF", a 4-byte size, then "WEBP".
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => decode_webp(input),
        // GIF89a spec section 17: the header is "GIF87a" or "GIF89a".
        [b'G', b'I', b'F', b'8', ..] => decode_gif(input),
        _ => Err(unsupported("input format")),
    }
}

/// Refuses an input before allocating for it.
fn check_size(w: u32, h: u32) -> Res<()> {
    if w == 0 || h == 0 {
        return Err("empty image".into());
    }
    if w as u64 * h as u64 > MAX_PIXELS {
        return Err(unsupported(format!("{w}x{h} is over {MAX_PIXELS} pixels")));
    }
    Ok(())
}

/// Full-resolution decode; the resampler does all the scaling. Decoding straight to the
/// target size in the DCT domain (jpeg-decoder's `scale`) cost 9–20 SSIMULACRA2 points on
/// downscaled photos against a full-decode reference, and zune-jpeg's full decode was as
/// fast or faster on everything but a 20 MP source (docs/research/2026-12-03-rust-pipeline).
fn decode_jpeg(input: &[u8]) -> Res<(Pixels, Option<Vec<u8>>)> {
    use zune_jpeg::zune_core::{colorspace::ColorSpace, options::DecoderOptions};
    let mut d = zune_jpeg::JpegDecoder::new(std::io::Cursor::new(input));
    d.decode_headers().map_err(|e| e.to_string())?;
    let (w, h) = d.dimensions().ok_or("jpeg: no header")?;
    check_size(w as u32, h as u32)?;
    // CMYK and YCCK need their ICC profile applied in CMYK, and greyscale stays one channel
    // in sharp's output; sharp handles all three.
    match d.input_colorspace() {
        Some(ColorSpace::YCbCr | ColorSpace::RGB) => {}
        other => return Err(unsupported(format!("jpeg colour space {other:?}"))),
    }
    d.set_options(
        DecoderOptions::default()
            // strict: a truncated file errors instead of decoding with grey filler rows,
            // as sharp (failOn: "warning") rejects it
            .set_strict_mode(true)
            .jpeg_set_out_colorspace(ColorSpace::RGB)
            .set_max_width(w)
            .set_max_height(h),
    );
    let data = d.decode().map_err(|e| e.to_string())?;
    if data.len() != w * h * 3 {
        return Err("jpeg: short decode".into());
    }
    let px = Pixels { width: w as u32, height: h as u32, channels: 3, data };
    Ok((px, d.icc_profile()))
}

fn decode_png(input: &[u8]) -> Res<(Pixels, Option<Vec<u8>>)> {
    let limits = png::Limits { bytes: (MAX_PIXELS * 8) as usize };
    let mut d = png::Decoder::new_with_limits(std::io::Cursor::new(input), limits);
    // palette and low bit depths expand to 8-bit, 16-bit strips to 8
    d.set_transformations(png::Transformations::normalize_to_color8());
    let mut r = d.read_info().map_err(|e| e.to_string())?;
    check_size(r.info().width, r.info().height)?;
    // sharp keeps 16-bit and greyscale PNGs as they are; this prototype would widen or narrow them.
    let info = r.info();
    if info.bit_depth == png::BitDepth::Sixteen
        || matches!(info.color_type, png::ColorType::Grayscale | png::ColorType::GrayscaleAlpha)
    {
        return Err(unsupported(format!("png {:?} at {:?}", info.color_type, info.bit_depth)));
    }
    let icc = r.info().icc_profile.as_ref().map(|p| p.to_vec());
    let mut buf = vec![0; r.output_buffer_size().ok_or("png: too large")?];
    let f = r.next_frame(&mut buf).map_err(|e| e.to_string())?;
    buf.truncate(f.buffer_size());
    let (data, channels) = match f.color_type {
        png::ColorType::Rgb => (buf, 3),
        png::ColorType::Rgba => (buf, 4),
        other => return Err(unsupported(format!("png colour type {other:?}"))),
    };
    Ok((Pixels { width: f.width, height: f.height, channels, data }, icc))
}

fn decode_webp(input: &[u8]) -> Res<(Pixels, Option<Vec<u8>>)> {
    let mut d = image_webp::WebPDecoder::new(std::io::Cursor::new(input)).map_err(|e| e.to_string())?;
    let (w, h) = d.dimensions();
    check_size(w, h)?;
    let channels = if d.has_alpha() { 4 } else { 3 };
    let icc = d.icc_profile().map_err(|e| e.to_string())?;
    let mut data = vec![0; d.output_buffer_size().ok_or("webp: too large")?];
    d.read_image(&mut data).map_err(|e| e.to_string())?;
    Ok((Pixels { width: w, height: h, channels, data }, icc))
}

/// First frame only: the route relays animated GIFs untouched before compress runs.
fn decode_gif(input: &[u8]) -> Res<(Pixels, Option<Vec<u8>>)> {
    let mut opts = gif::DecodeOptions::new();
    opts.set_color_output(gif::ColorOutput::RGBA);
    let mut d = opts.read_info(std::io::Cursor::new(input)).map_err(|e| e.to_string())?;
    let (w, h) = (d.width() as usize, d.height() as usize);
    check_size(w as u32, h as u32)?;
    let f = d.read_next_frame().map_err(|e| e.to_string())?.ok_or("gif: no frame")?;
    let (fw, fh, left, top) = (f.width as usize, f.height as usize, f.left as usize, f.top as usize);
    if f.buffer.len() < fw * fh * 4 {
        return Err("gif: short frame".into());
    }
    // A frame can cover part of the canvas, or reach past it; the rest is transparent.
    let mut data = vec![0u8; w * h * 4];
    let cols = fw.min(w.saturating_sub(left));
    let rows = if cols == 0 { 0 } else { fh.min(h.saturating_sub(top)) };
    for row in 0..rows {
        let src = row * fw * 4;
        let dst = ((top + row) * w + left) * 4;
        data[dst..dst + cols * 4].copy_from_slice(&f.buffer[src..src + cols * 4]);
    }
    let (w, h) = (w as u32, h as u32);
    Ok((Pixels { width: w, height: h, channels: 4, data }, None))
}

// ---- colour, resize, blur ----------------------------------------------------------

fn to_srgb(px: &mut Pixels, icc: &[u8]) -> Res<()> {
    use moxcms::{ColorProfile, Layout, TransformOptions};
    let src = ColorProfile::new_from_slice(icc).map_err(|e| format!("icc: {e:?}"))?;
    let layout = if px.channels == 4 { Layout::Rgba } else { Layout::Rgb };
    let t = src
        .create_transform_8bit(layout, &ColorProfile::new_srgb(), layout, TransformOptions::default())
        .map_err(|e| unsupported(format!("icc profile ({e:?})")))?;
    let mut out = vec![0u8; px.data.len()];
    t.transform(&px.data, &mut out).map_err(|e| format!("icc: {e:?}"))?;
    px.data = out;
    Ok(())
}

/// `fit: "inside"`, `withoutEnlargement: true`, inside `max_w` x `max_h`.
fn fit_dimensions(w: u32, h: u32, max_w: u32, max_h: u32) -> (u32, u32) {
    if w <= max_w && h <= max_h {
        return (w, h);
    }
    let ratio = (max_w as f64 / w as f64).min(max_h as f64 / h as f64);
    (((w as f64 * ratio).round() as u32).max(1), ((h as f64 * ratio).round() as u32).max(1))
}

fn fit_inside(px: Pixels, max_w: u32, max_h: u32) -> Res<Pixels> {
    use fast_image_resize::{images::Image, FilterType, PixelType, ResizeAlg, ResizeOptions, Resizer};
    let (w, h) = fit_dimensions(px.width, px.height, max_w, max_h);
    if (w, h) == (px.width, px.height) {
        return Ok(px);
    }
    let kind = if px.channels == 4 { PixelType::U8x4 } else { PixelType::U8x3 };
    let src = Image::from_vec_u8(px.width, px.height, px.data, kind).map_err(|e| e.to_string())?;
    let mut dst = Image::new(w, h, kind);
    // Lanczos3 is sharp's default kernel. RGBA is premultiplied while it resamples.
    let opts = ResizeOptions::new().resize_alg(ResizeAlg::Convolution(FilterType::Lanczos3));
    Resizer::new().resize(&src, &mut dst, &opts).map_err(|e| e.to_string())?;
    Ok(Pixels { width: w, height: h, channels: px.channels, data: dst.into_vec() })
}

/// A Gaussian approximated by box passes: cost per pixel does not grow with sigma,
/// unlike libvips's kernel (1,095 ms against 44 ms at sigma 50 on 4096 px).
/// RGBA is blurred premultiplied, as sharp does, so transparent pixels' colour does not
/// bleed into visible edges.
fn blur(px: &mut Pixels, sigma: f32) -> Res<()> {
    use libblur::{BlurImage, BlurImageMut, CLTParameters, FastBlurChannels, ThreadingPolicy};
    if px.channels == 4 {
        premultiply(&mut px.data);
    }
    let ch = if px.channels == 4 { FastBlurChannels::Channels4 } else { FastBlurChannels::Channels3 };
    let src = BlurImage::borrow(&px.data, px.width, px.height, ch);
    let mut dst = BlurImageMut::alloc(px.width, px.height, ch);
    libblur::gaussian_box_blur(&src, &mut dst, CLTParameters::new(sigma), ThreadingPolicy::Single)
        .map_err(|e| format!("blur: {e:?}"))?;
    px.data = dst.data.borrow().to_vec();
    if px.channels == 4 {
        unpremultiply(&mut px.data);
    }
    Ok(())
}

fn premultiply(rgba: &mut [u8]) {
    for p in rgba.chunks_exact_mut(4) {
        let a = p[3] as u32;
        for c in &mut p[..3] {
            *c = ((*c as u32 * a + 127) / 255) as u8;
        }
    }
}

fn unpremultiply(rgba: &mut [u8]) {
    for p in rgba.chunks_exact_mut(4) {
        let a = p[3] as u32;
        if a == 0 {
            p[..3].fill(0);
            continue;
        }
        for c in &mut p[..3] {
            *c = ((*c as u32 * 255 + a / 2) / a).min(255) as u8;
        }
    }
}

/// JPEG has no alpha. libvips flattens onto black before it saves, so this does too.
fn flatten_on_black(rgba: &[u8]) -> Vec<u8> {
    rgba.chunks_exact(4)
        .flat_map(|p| {
            let a = p[3] as u32;
            [0, 1, 2].map(|i| ((p[i] as u32 * a + 127) / 255) as u8)
        })
        .collect()
}

// ---- encode ------------------------------------------------------------------------

fn encode_avif(px: &Pixels, o: &Options) -> Res<Vec<u8>> {
    let requested = o.quality.unwrap_or(DEFAULT_AVIF_QUALITY).min(100) as f32;
    let q = requested + RAVIF_QUALITY_OFFSET_AT_50 * (100.0 - requested) / 50.0;
    let enc = ravif::Encoder::new()
        .with_quality(q.clamp(1.0, 100.0))
        .with_speed(RAVIF_SPEED)
        // ravif defaults to 10-bit; the proxy ships 8-bit
        .with_bit_depth(ravif::BitDepth::Eight)
        // 4:2:0, as the proxy ships; added in vendor/ravif (3.6% smaller at 0.82x the CPU)
        .with_chroma_420(true)
        // one core per encode: rav1e single-threaded, and ravif's `threading` feature is off
        // (Cargo.toml), so colour and alpha encode one after the other
        .with_num_threads(Some(1));
    let (w, h) = (px.width as usize, px.height as usize);
    let out = if px.channels == 4 {
        let rgba: Vec<rgb::RGBA8> = px.data.chunks_exact(4).map(|p| rgb::RGBA8::new(p[0], p[1], p[2], p[3])).collect();
        enc.encode_rgba(imgref::Img::new(&rgba[..], w, h))
    } else {
        let rgb: Vec<rgb::RGB8> = px.data.chunks_exact(3).map(|p| rgb::RGB8::new(p[0], p[1], p[2])).collect();
        enc.encode_rgb(imgref::Img::new(&rgb[..], w, h))
    };
    Ok(out.map_err(|e| format!("avif: {e}"))?.avif_file)
}

/// The shipped settings: baseline, trellis, overshoot deringing, quant table 3, 4:2:0.
fn encode_jpeg(px: &Pixels, o: &Options) -> Res<Vec<u8>> {
    let q = o.quality.unwrap_or(DEFAULT_QUALITY).clamp(1, 100) as u8;
    let enc = mozjpeg_rs::Encoder::baseline_optimized().quality(q);
    let out = if px.channels == 4 {
        enc.encode_rgb(&flatten_on_black(&px.data), px.width, px.height)
    } else {
        enc.encode_rgb(&px.data, px.width, px.height)
    };
    out.map_err(|e| format!("jpeg: {e}"))
}

/// Lossless, adaptive filtering per row, like the shipped `png({ adaptiveFiltering: true })`.
fn encode_png(px: &Pixels, _o: &Options) -> Res<Vec<u8>> {
    let mut out = Vec::new();
    let mut e = png::Encoder::new(&mut out, px.width, px.height);
    e.set_color(if px.channels == 4 { png::ColorType::Rgba } else { png::ColorType::Rgb });
    e.set_depth(png::BitDepth::Eight);
    e.set_filter(png::Filter::Adaptive);
    e.set_compression(png::Compression::Balanced);
    let mut w = e.write_header().map_err(|e| e.to_string())?;
    w.write_image_data(&px.data).map_err(|e| e.to_string())?;
    w.finish().map_err(|e| e.to_string())?;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn options(content_type: &str) -> Options {
        Options { content_type: content_type.into(), width: MAX_SIDE, blur: None, quality: None, no_op_profile: false }
    }

    /// GIF89a, 2x2 canvas, one 1x1 frame at (10, 1): outside the logical screen.
    const GIF_FRAME_OFF_CANVAS: &[u8] = &[
        b'G', b'I', b'F', b'8', b'9', b'a', 2, 0, 2, 0, 0x80, 0, 0, // screen, 2-entry palette
        255, 0, 0, 0, 0, 255, // palette
        0x2C, 10, 0, 1, 0, 1, 0, 1, 0, 0, // image descriptor
        2, 2, 0x44, 0x01, 0, // LZW min code size, one sub-block, terminator
        0x3B,
    ];

    #[test]
    fn clips_a_gif_frame_that_reaches_past_the_canvas() {
        let (px, _) = decode_gif(GIF_FRAME_OFF_CANVAS).unwrap();
        assert_eq!((px.width, px.height), (2, 2));
        assert!(px.data.iter().all(|&v| v == 0));
    }

    #[test]
    fn refuses_a_canvas_over_the_pixel_limit_before_allocating() {
        let mut huge = GIF_FRAME_OFF_CANVAS.to_vec();
        huge[6..10].copy_from_slice(&[0x30, 0x75, 0x30, 0x75]); // 30000x30000
        let err = compress_bytes(&huge, &options("image/png")).unwrap_err();
        assert!(err.starts_with("unsupported:"), "{err}");
    }

    #[test]
    fn maps_avif_quality_monotonically() {
        let map = |q: f32| q + RAVIF_QUALITY_OFFSET_AT_50 * (100.0 - q) / 50.0;
        assert_eq!(map(50.0), 72.0);
        assert_eq!(map(100.0), 100.0);
        assert!(map(85.0) < map(90.0) && map(90.0) < map(99.0) && map(99.0) < 100.0);
    }

    #[test]
    fn flattens_alpha_onto_black() {
        assert_eq!(flatten_on_black(&[255, 255, 255, 0, 200, 80, 40, 128]), vec![0, 0, 0, 100, 40, 20]);
    }

    #[test]
    fn fits_inside_without_enlarging() {
        assert_eq!(fit_dimensions(800, 600, 4096, 4096), (800, 600));
        assert_eq!(fit_dimensions(5272, 3948, 1200, 4096), (1200, 899));
        assert_eq!(fit_dimensions(1000, 10000, 4096, 4096), (410, 4096));
    }
}
