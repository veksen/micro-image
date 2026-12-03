//! Measurement harness for the Rust image-pipeline investigation.
//! Every timing is process CPU (user+sys via getrusage), best of N, from in-memory pixels.
use std::{env, fs, time::Instant};

mod proto;

mod util {
    pub fn cpu_ms() -> f64 {
        unsafe {
            let mut u: libc::rusage = std::mem::zeroed();
            libc::getrusage(libc::RUSAGE_SELF, &mut u);
            let t = |tv: libc::timeval| tv.tv_sec as f64 * 1e3 + tv.tv_usec as f64 / 1e3;
            t(u.ru_utime) + t(u.ru_stime)
        }
    }
    /// Runs `f` n times; returns (best cpu ms, best wall ms, last result).
    pub fn best<T>(n: usize, mut f: impl FnMut() -> T) -> (f64, f64, T) {
        let (mut bc, mut bw, mut last) = (f64::MAX, f64::MAX, None);
        for _ in 0..n {
            let (c0, w0) = (cpu_ms(), std::time::Instant::now());
            let r = f();
            bc = bc.min(cpu_ms() - c0);
            bw = bw.min(w0.elapsed().as_secs_f64() * 1e3);
            last = Some(r);
        }
        (bc, bw, last.unwrap())
    }
    /// Decodes an 8-bit RGB or RGBA PNG; returns (w, h, channels, bytes).
    pub fn read_png(path: &str) -> (usize, usize, usize, Vec<u8>) {
        let dec = png::Decoder::new(std::io::BufReader::new(std::fs::File::open(path).unwrap()));
        let mut r = dec.read_info().unwrap();
        let mut buf = vec![0; r.output_buffer_size().unwrap()];
        let info = r.next_frame(&mut buf).unwrap();
        assert_eq!(info.bit_depth, png::BitDepth::Eight, "{path}: 8-bit only");
        let ch = match info.color_type { png::ColorType::Rgb => 3, png::ColorType::Rgba => 4, c => panic!("{path}: {c:?}") };
        buf.truncate(info.width as usize * info.height as usize * ch);
        (info.width as usize, info.height as usize, ch, buf)
    }
}
use util::*;

fn to_rgb(ch: usize, px: &[u8]) -> Vec<rgb::RGB8> {
    px.chunks_exact(ch).map(|p| rgb::RGB8::new(p[0], p[1], p[2])).collect()
}

fn main() {
    let a: Vec<String> = env::args().collect();
    match a[1].as_str() {
        // metric <ref.png> <dist.png>  -> ssimulacra2 butteraugli_max butteraugli_p3
        "metric" => {
            let (w, h, c1, r) = read_png(&a[2]);
            let (w2, h2, c2, d) = read_png(&a[3]);
            assert_eq!((w, h), (w2, h2));
            let f = |ch: usize, px: &[u8]| -> Vec<[f32; 3]> {
                px.chunks_exact(ch).map(|p| [p[0] as f32 / 255., p[1] as f32 / 255., p[2] as f32 / 255.]).collect()
            };
            use ssimulacra2::{ColorPrimaries as P, Rgb, TransferCharacteristic as T};
            let s = ssimulacra2::compute_frame_ssimulacra2(
                Rgb::new(f(c1, &r), w, h, T::SRGB, P::BT709).unwrap(),
                Rgb::new(f(c2, &d), w, h, T::SRGB, P::BT709).unwrap(),
            )
            .unwrap();
            let (ra, da) = (to_rgb(c1, &r), to_rgb(c2, &d));
            let b = butteraugli::butteraugli(
                imgref::Img::new(&ra[..], w, h),
                imgref::Img::new(&da[..], w, h),
                &butteraugli::ButteraugliParams::default(),
            )
            .unwrap();
            println!("{s:.3} {:.4} {:.4}", b.score, b.pnorm_3);
        }
        // ravif <in.png> <quality> <speed> <depth 8|10> <out.avif> <runs>
        "ravif" => {
            let (w, h, ch, px) = read_png(&a[2]);
            let q: f32 = a[3].parse().unwrap();
            let speed: u8 = a[4].parse().unwrap();
            let depth = if a[5] == "10" { ravif::BitDepth::Ten } else { ravif::BitDepth::Eight };
            let runs: usize = a[7].parse().unwrap();
            let enc = ravif::Encoder::new()
                .with_quality(q)
                .with_speed(speed)
                .with_bit_depth(depth)
                .with_num_threads(Some(1));
            let rgbpx = to_rgb(ch, &px);
            let (cpu, wall, out) = best(runs, || enc.encode_rgb(imgref::Img::new(&rgbpx[..], w, h)).unwrap());
            fs::write(&a[6], &out.avif_file).unwrap();
            println!("{} {cpu:.1} {wall:.1}", out.avif_file.len());
        }
        // jpeg <in.jpg> <width> <zune|jdscaled|jdfull> <runs> [out.png]
        // decode + resize (fit inside width x 4096, never enlarge, Lanczos3), as compress() does.
        "jpeg" => {
            let data = fs::read(&a[2]).unwrap();
            let tw: u32 = a[3].parse().unwrap();
            let runs: usize = a[5].parse().unwrap();
            let (cpu, wall, (w, h, out)) = best(runs, || {
                let (sw, sh, px) = match a[4].as_str() {
                    "zune" => {
                        let mut d = zune_jpeg::JpegDecoder::new(std::io::Cursor::new(&data[..]));
                        let px = d.decode().unwrap();
                        let i = d.info().unwrap();
                        (i.width as u32, i.height as u32, px)
                    }
                    m => {
                        let mut d = jpeg_decoder::Decoder::new(&data[..]);
                        d.read_info().unwrap();
                        let i = d.info().unwrap();
                        let (sw, sh) = (i.width as u32, i.height as u32);
                        let th = ((sh as f64) * tw as f64 / sw as f64).round() as u16;
                        let (sw, sh) = if m == "jdscaled" { let (x, y) = d.scale(tw as u16, th).unwrap(); (x as u32, y as u32) } else { (sw, sh) };
                        (sw, sh, d.decode().unwrap())
                    }
                };
                assert_eq!(px.len(), (sw * sh * 3) as usize);
                let (w, h) = if sw > tw { (tw, std::env::var("TH").ok().map(|v| v.parse().unwrap()).unwrap_or(((sh as f64) * tw as f64 / sw as f64).round().max(1.) as u32)) } else { (sw, sh) };
                let src = fast_image_resize::images::Image::from_vec_u8(sw, sh, px, fast_image_resize::PixelType::U8x3).unwrap();
                let mut dst = fast_image_resize::images::Image::new(w, h, fast_image_resize::PixelType::U8x3);
                let opts = fast_image_resize::ResizeOptions::new().resize_alg(fast_image_resize::ResizeAlg::Convolution(fast_image_resize::FilterType::Lanczos3));
                fast_image_resize::Resizer::new().resize(&src, &mut dst, &opts).unwrap();
                (w, h, dst.into_vec())
            });
            if let Some(o) = a.get(6) {
                let mut e = png::Encoder::new(std::io::BufWriter::new(fs::File::create(o).unwrap()), w, h);
                e.set_color(png::ColorType::Rgb);
                e.write_header().unwrap().write_image_data(&out).unwrap();
            }
            println!("{w}x{h} {cpu:.1} {wall:.1}");
        }
        // <zenwebp|iwebp|mozjpegrs> <in.png> <quality> <out> <runs>
        "zenwebp" | "iwebp" | "mozjpegrs" => {
            let (w, h, ch, px) = read_png(&a[2]);
            assert_eq!(ch, 3, "opaque only");
            let q: f32 = a[3].parse().unwrap();
            let runs: usize = a[5].parse().unwrap();
            let (cpu, wall, out) = best(runs, || match a[1].as_str() {
                "zenwebp" => {
                    let cfg = zenwebp::LossyConfig::new().with_quality(q).with_method(4);
                    zenwebp::EncodeRequest::lossy(&cfg, &px, zenwebp::PixelLayout::Rgb8, w as u32, h as u32).encode().unwrap()
                }
                "iwebp" => {
                    let mut out = Vec::new();
                    let mut e = image_webp::WebPEncoder::new(&mut out);
                    let mut p = image_webp::EncoderParams::default();
                    p.use_lossy = true;
                    p.lossy_quality = q as u8;
                    e.set_params(p);
                    e.encode(&px, w as u32, h as u32, image_webp::ColorType::Rgb8).unwrap();
                    out
                }
                _ => mozjpeg_rs::Encoder::baseline_optimized().quality(q as u8).encode_rgb(&px, w as u32, h as u32).unwrap(),
            });
            fs::write(&a[4], &out).unwrap();
            println!("{} {cpu:.1} {wall:.1}", out.len());
        }
        // blur <in.png> <sigma> <gauss|gaussexact|fast|stack> <radius-multiplier> <runs> <out.png>
        "blur" => {
            use libblur::*;
            let (w, h, ch, px) = read_png(&a[2]);
            assert_eq!(ch, 3);
            let sigma: f64 = a[3].parse().unwrap();
            let mul: f64 = a[5].parse().unwrap();
            let runs: usize = a[6].parse().unwrap();
            let (w, h) = (w as u32, h as u32);
            let edge = EdgeMode2D::new(EdgeMode::Clamp);
            let (cpu, wall, out) = best(runs, || {
                let src = BlurImage::borrow(&px, w, h, FastBlurChannels::Channels3);
                let mut dst = BlurImageMut::alloc(w, h, FastBlurChannels::Channels3);
                match a[4].as_str() {
                    "gauss" | "gaussexact" => {
                        let mode = if a[4] == "gauss" { ConvolutionMode::FixedPoint } else { ConvolutionMode::Exact };
                        gaussian_blur(&src, &mut dst, GaussianBlurParams::new_from_sigma(sigma), edge, ThreadingPolicy::Single, mode).unwrap();
                    }
                    m => {
                        src.copy_to_mut(&mut dst).unwrap();
                        let r = AnisotropicRadius::new((sigma * mul).round() as u32);
                        if m == "fast" { fast_gaussian(&mut dst, r, ThreadingPolicy::Single, edge).unwrap() } else { stack_blur(&mut dst, r, ThreadingPolicy::Single).unwrap() }
                    }
                }
                dst.data.borrow().to_vec()
            });
            let mut e = png::Encoder::new(std::io::BufWriter::new(fs::File::create(&a[7]).unwrap()), w, h);
            e.set_color(png::ColorType::Rgb);
            e.write_header().unwrap().write_image_data(&out).unwrap();
            println!("{cpu:.1} {wall:.1}");
        }
        // icc <in.png (untransformed pixels)> <profile.icc> <perceptual|relative> <runs> <out.png>
        "icc" => {
            use moxcms::*;
            let (w, h, ch, px) = read_png(&a[2]);
            assert_eq!(ch, 3);
            let icc = fs::read(&a[3]).unwrap();
            let runs: usize = a[5].parse().unwrap();
            let src = ColorProfile::new_from_slice(&icc).unwrap();
            let dst = ColorProfile::new_srgb();
            let mut o = TransformOptions::default();
            o.rendering_intent = if a[4] == "relative" { RenderingIntent::RelativeColorimetric } else { RenderingIntent::Perceptual };
            let (cpu, wall, out) = best(runs, || {
                let t = src.create_transform_8bit(Layout::Rgb, &dst, Layout::Rgb, o).unwrap();
                let mut out = vec![0u8; px.len()];
                t.transform(&px, &mut out).unwrap();
                out
            });
            let mut e = png::Encoder::new(std::io::BufWriter::new(fs::File::create(&a[6]).unwrap()), w as u32, h as u32);
            e.set_color(png::ColorType::Rgb);
            e.write_header().unwrap().write_image_data(&out).unwrap();
            println!("{cpu:.1} {wall:.1}");
        }
        // pngenc <in.png> <fast|balanced|high> <runs> <out.png>
        "pngenc" => {
            let (w, h, ch, px) = read_png(&a[2]);
            let runs: usize = a[4].parse().unwrap();
            let (cpu, wall, out) = best(runs, || {
                let mut out = Vec::new();
                let mut e = png::Encoder::new(&mut out, w as u32, h as u32);
                e.set_color(if ch == 4 { png::ColorType::Rgba } else { png::ColorType::Rgb });
                match a[3].strip_prefix("level") { Some(n) => e.set_deflate_compression(png::DeflateCompression::Level(n.parse().unwrap())), None => e.set_compression(match a[3].as_str() { "fast" => png::Compression::Fast, "high" => png::Compression::High, _ => png::Compression::Balanced }) }
                e.set_filter(png::Filter::Adaptive);
                e.write_header().unwrap().write_image_data(&px).unwrap();
                out
            });
            fs::write(&a[5], &out).unwrap();
            println!("{} {cpu:.1} {wall:.1}", out.len());
        }
        // stages <in> <image/avif|image/jpeg|image/png> <width> <runs>
        // Times each stage of the prototype's pipeline (proto.rs, generated from
        // apps/cache/native). Prints best CPU ms per stage over <runs>.
        "stages" => {
            let input = fs::read(&a[2]).unwrap();
            let o = proto::Options { content_type: a[3].clone(), width: a[4].parse().unwrap(), blur: None, quality: None, no_op_profile: false };
            let runs: usize = a[5].parse().unwrap();
            let mut best = [f64::MAX; 4];
            let mut bytes = 0;
            for _ in 0..runs {
                let t = cpu_ms();
                let (mut px, icc) = proto::decode(&input, o.width).unwrap();
                let t1 = cpu_ms();
                if let Some(icc) = icc { proto::to_srgb(&mut px, &icc).unwrap(); }
                let t2 = cpu_ms();
                let px = proto::fit_inside(px, o.width, proto::MAX_SIDE).unwrap();
                let t3 = cpu_ms();
                let out = match o.content_type.as_str() {
                    "image/avif" => proto::encode_avif(&px, &o),
                    "image/png" => proto::encode_png(&px, &o),
                    _ => proto::encode_jpeg(&px, &o),
                }.unwrap();
                let t4 = cpu_ms();
                bytes = out.len();
                for (i, d) in [t1 - t, t2 - t1, t3 - t2, t4 - t3].into_iter().enumerate() { best[i] = best[i].min(d); }
            }
            println!("decode {:.1} icc {:.1} resize {:.1} encode {:.1} total {:.1} bytes {bytes}", best[0], best[1], best[2], best[3], best.iter().sum::<f64>());
        }
        _ => panic!("unknown subcommand"),
    }
    let _ = Instant::now();
}
