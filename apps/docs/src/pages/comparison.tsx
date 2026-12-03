import React from "react";

type Row = readonly React.ReactNode[];

// Every column after the first gets a left rule, so side-by-side comparisons read as columns.
const cellClass = (i: number) =>
  i === 0 ? "py-2 pr-4" : "py-2 px-3 border-l border-mauve-4 dark:border-mauvedark-4";

function Table({ head, rows }: { head: Row; rows: readonly Row[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left tabular-nums border-collapse">
        <thead>
          <tr className="border-b border-mauve-6 dark:border-mauvedark-6">
            {head.map((cell, i) => (
              <th key={i} scope="col" className={`${cellClass(i)} font-semibold align-bottom`}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-mauve-4 dark:border-mauvedark-4">
              {row.map((cell, c) =>
                c === 0 ? (
                  <th key={c} scope="row" className={`${cellClass(c)} font-medium align-top`}>
                    {cell}
                  </th>
                ) : (
                  <td key={c} className={`${cellClass(c)} align-top whitespace-nowrap`}>
                    {cell}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Section({ title, children }: React.PropsWithChildren<{ title: string }>) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

const layouts = ["Full width", "768px column", "Grid cell", "240px thumbnail"];

const kb = (...values: number[]) => values.map((n) => `${n.toLocaleString("en-US")} KB`);
const ms = (...values: number[]) => values.map((n) => `${n.toLocaleString("en-US")} ms`);

export default function Comparison() {
  return (
    <>
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold">Comparison</h1>
        <p>
          micro-image downloads fewer image bytes than next/image in every layout and screen
          measured, with next/image&apos;s AVIF turned on or off. At full width the gap is the
          encoder: on the benchmark photo, micro-image&apos;s AVIF needs 0.81× the bytes of
          next/image&apos;s at equal quality. Across 10 images the two are about even, and text
          favours next/image. In a narrower slot it is the width: next/image with
          sizes=&quot;100vw&quot; fetches the screen&apos;s width wherever the image sits. With its
          imgproxy provider, the component gets JPEG and downloads 2.2–2.3× more than on its own
          proxy.
        </p>
        <p>
          With a written sizes, micro-image&apos;s eager image finishes first in every case
          measured. Without one, it waits for hydration to measure its box, which puts it 63–100 ms
          behind next/image on a phone. imgproxy uses less CPU than micro-image&apos;s proxy on
          every format measured.
        </p>
        <p>
          The numbers are from main at commit ca28f53, measured on 2026-12-03. That is newer than
          the 0.0.3 release on npm. These runs pass src, width and height by hand. The build plugin
          is in the repository but not published, and it was not measured.
        </p>
      </div>

      <Section title="Bytes: fewer in every case, mostly from the width in narrow slots">
        <p>Kilobytes downloaded for the first, eager image. All rows use the same source photo.</p>
        <ul className="list-disc pl-6 flex flex-col gap-1">
          <li>
            next/image uses sizes=&quot;100vw&quot;, its usual value when the layout is unknown. The
            WebP row uses its default formats, at quality 75. The AVIF row sets images.formats to
            AVIF then WebP; Next.js then encodes AVIF at quality 55, effort 3, with full-resolution
            colour (4:4:4).
          </li>
          <li>
            The hand-written row is a plain img with a sizes that matches the box, WebP at quality
            75.
          </li>
          <li>
            micro-image gets AVIF at quality 50, effort 3, with half-resolution colour (4:2:0). The
            proxy picks it from the browser&apos;s Accept header.
          </li>
          <li>
            @unpic/react uses its Next.js entry, which sends images through Next.js&apos;s
            optimizer, so it gets WebP at quality 75 like next/image. It is given the box&apos;s
            widest CSS width (768px, 632px, 240px) with its constrained layout, and its fullWidth
            layout at full width. It derives sizes from that width.
          </li>
          <li>
            micro-image on imgproxy is the same component with provider=&quot;imgproxy&quot;,
            against a stock imgproxy 4.0.26. The provider puts .jpg on every URL, so imgproxy serves
            JPEG at quality 75, never AVIF or WebP.
          </li>
        </ul>
        <p className="font-medium">Desktop, 1920×1080 at DPR 1</p>
        <Table
          head={["", ...layouts]}
          rows={[
            ["next/image, WebP", ...kb(175, 175, 175, 175)],
            ["next/image, AVIF", ...kb(150, 150, 150, 150)],
            ["Hand-written sizes", ...kb(175, 38, 25, 6)],
            ["@unpic/react", ...kb(175, 39, 25, 6)],
            ["micro-image", ...kb(117, 24, 19, 5)],
            ["micro-image, sizes written", ...kb(117, 24, 19, 5)],
            ["micro-image on imgproxy", ...kb(266, 55, 44, 11)],
          ]}
        />
        <p className="font-medium">Laptop, 1280×800 at DPR 2</p>
        <Table
          head={["", ...layouts]}
          rows={[
            ["next/image, WebP", ...kb(665, 665, 665, 665)],
            ["next/image, AVIF", ...kb(559, 559, 559, 559)],
            ["Hand-written sizes", ...kb(664, 175, 175, 25)],
            ["@unpic/react", ...kb(665, 175, 175, 25)],
            ["micro-image", ...kb(117, 84, 66, 15)],
            ["micro-image, sizes written", ...kb(117, 84, 58, 11)],
            ["micro-image on imgproxy", ...kb(266, 193, 152, 33)],
          ]}
        />
        <p className="font-medium">Phone, 375×812 at DPR 3</p>
        <Table
          head={["", ...layouts]}
          rows={[
            ["next/image, WebP", ...kb(75, 75, 75, 75)],
            ["next/image, AVIF", ...kb(66, 66, 66, 66)],
            ["Hand-written sizes", ...kb(75, 63, 25, 33)],
            ["@unpic/react", ...kb(75, 75, 75, 33)],
            ["micro-image", ...kb(51, 51, 15, 30)],
            ["micro-image, sizes written", ...kb(51, 43, 11, 24)],
            ["micro-image on imgproxy", ...kb(112, 112, 33, 68)],
          ]}
        />
        <p>
          At full width on desktop, next/image with AVIF and micro-image both fetch about 1900px, so
          the 150 KB against 117 KB gap is the encoder settings above. On this photo it is not a
          quality gap: at 1920w the two files score 64.4 and 64.5 on SSIMULACRA2.
        </p>
        <p>
          Both tables below use the benchmark photo and take next/image&apos;s shipped files as the
          anchor. SSIMULACRA2 runs from 0 to 100; higher is closer to the original.
        </p>
        <p className="font-medium">Same SSIMULACRA2 score: bytes each needs (lower is better)</p>
        <Table
          head={[
            "Width",
            "next/image AVIF",
            "micro-image AVIF",
            "next/image WebP",
            "micro-image AVIF",
          ]}
          rows={[
            [
              "1920w",
              "149.6 KB at 64.5",
              "120.8 KB (0.81×)",
              "174.7 KB at 63.3",
              "114.6 KB (0.66×)",
            ],
            ["1200w", "65.5 KB at 66.9", "54.4 KB (0.83×)", "75.0 KB at 64.9", "49.9 KB (0.67×)"],
            ["828w", "34.0 KB at 69.1", "30.0 KB (0.88×)", "38.1 KB at 66.5", "26.2 KB (0.69×)"],
            ["640w", "22.2 KB at 70.8", "20.3 KB (0.92×)", "24.9 KB at 68.1", "18.1 KB (0.73×)"],
            ["256w", "5.5 KB at 76.0", "5.4 KB (0.98×)", "5.7 KB at 73.3", "4.5 KB (0.79×)"],
          ]}
        />
        <p className="font-medium">Same bytes: SSIMULACRA2 score each reaches (higher is better)</p>
        <Table
          head={[
            "Width",
            "Size",
            "next/image AVIF",
            "micro-image AVIF",
            "Size",
            "next/image WebP",
            "micro-image AVIF",
          ]}
          rows={[
            ["1920w", "149.6 KB", "64.5", "68.4", "174.7 KB", "63.3", "71.2"],
            ["1200w", "65.5 KB", "66.9", "70.4", "75.0 KB", "64.9", "73.0"],
            ["828w", "34.0 KB", "69.1", "71.7", "38.1 KB", "66.5", "74.0"],
            ["640w", "22.2 KB", "70.8", "72.5", "24.9 KB", "68.1", "74.6"],
            ["256w", "5.5 KB", "76.0", "77.0", "5.7 KB", "73.3", "77.4"],
          ]}
        />
        <p>
          The photo is micro-image&apos;s best case. Across 10 images at widths from 256px to 1920px
          (46 cases), the medians are close to even against next/image&apos;s AVIF: 0.98× the bytes
          at the same score, or 0.3 points higher at the same bytes. Against its WebP they are 0.75×
          the bytes, or 6.0 points higher. As shipped, micro-image&apos;s AVIF scores lower than
          next/image&apos;s in 40 of the 46 cases.
        </p>
        <p>
          On text, micro-image&apos;s half-resolution colour (4:2:0) loses. A diagram with text
          needs 1.53× the bytes at 1200w, and at 640w, 828w and 1920w it never reaches
          next/image&apos;s score, even at quality 100. A light UI screenshot needs 1.24× the bytes
          at 1920w, or scores 3.6 points lower at the same bytes.
        </p>
        <p>
          The laptop full-width cell is not a fair win. micro-image&apos;s widths stop at 1900w, so
          it delivers 74% of the 2560px the box needs. next/image fetches 3840w, 150% of it.
        </p>
        <p>Without a written sizes, micro-image picks a width at most 25% wider than the box.</p>
        <p>
          @unpic/react matches the hand-written sizes on desktop. Below 768px its sizes falls back
          to 100vw, so on the phone the column and the grid cell both fetch 1200w (75 KB). For the
          grid cell that is 2.4× the width it needs.
        </p>
        <p>
          micro-image on imgproxy downloads 2.2–2.3× the bytes of micro-image on its own proxy, in
          every cell. That is the cost of the JPEG-only provider.
        </p>
        <p>
          Six lazy images in a grid below the fold, desktop: next/image with sizes=&quot;100vw&quot;
          downloads 1,051 KB as WebP and 898 KB as AVIF. A plain img with sizes=&quot;auto&quot;
          downloads 151 KB, and @unpic/react given the cell&apos;s width downloads 152 KB.
          micro-image, which uses sizes=&quot;auto&quot; for lazy images, downloads 65 KB, and 148
          KB on imgproxy.
        </p>
      </Section>

      <Section title="Time: first with a written sizes; without one, behind on phones">
        <p>Milliseconds from the document request until the eager image finished downloading.</p>
        <p className="font-medium">Desktop, 1920×1080 at DPR 1</p>
        <Table
          head={["", ...layouts]}
          rows={[
            ["next/image, WebP", ...ms(344, 346, 342, 345)],
            ["next/image, AVIF", ...ms(326, 329, 322, 326)],
            ["Hand-written sizes", ...ms(345, 211, 191, 132)],
            ["@unpic/react", ...ms(359, 220, 178, 126)],
            ["micro-image", ...ms(414, 341, 331, 315)],
            ["micro-image, sizes written", ...ms(302, 185, 174, 122)],
            ["micro-image on imgproxy", ...ms(770, 633, 595, 559)],
          ]}
        />
        <p className="font-medium">Laptop, 1280×800 at DPR 2</p>
        <Table
          head={["", ...layouts]}
          rows={[
            ["next/image, WebP", ...ms(737, 742, 749, 754)],
            ["next/image, AVIF", ...ms(663, 666, 663, 662)],
            ["Hand-written sizes", ...ms(745, 343, 344, 187)],
            ["@unpic/react", ...ms(759, 363, 359, 188)],
            ["micro-image", ...ms(396, 390, 364, 317)],
            ["micro-image, sizes written", ...ms(297, 271, 241, 143)],
            ["micro-image on imgproxy", ...ms(835, 754, 678, 573)],
          ]}
        />
        <p className="font-medium">Phone, 375×812 at DPR 3</p>
        <Table
          head={["", ...layouts]}
          rows={[
            ["next/image, WebP", ...ms(267, 263, 265, 269)],
            ["next/image, AVIF", ...ms(257, 256, 260, 257)],
            ["Hand-written sizes", ...ms(266, 250, 191, 206)],
            ["@unpic/react", ...ms(282, 282, 284, 210)],
            ["micro-image", ...ms(357, 353, 328, 338)],
            ["micro-image, sizes written", ...ms(233, 220, 147, 188)],
            ["micro-image on imgproxy", ...ms(661, 704, 602, 608)],
          ]}
        />
        <p>
          An eager image without a written sizes has no srcset in the server HTML. The component
          waits for hydration, measures the box, then sets srcset, so the request starts after
          JavaScript runs. On a phone that puts it 63–90 ms behind next/image with WebP and 68–100
          ms behind it with AVIF. On desktop it is behind next/image with WebP only at full width,
          by 70 ms. Against next/image with AVIF it is 88 ms behind at full width, about 10 ms
          behind in the column and grid, and 11 ms ahead for the thumbnail. With a written sizes,
          the srcset is in the HTML and the browser starts the request while parsing.
        </p>
        <p>
          micro-image on imgproxy is the slowest row in every cell on desktop (559–770 ms) and on
          the phone (602–704 ms). On the laptop, next/image is slower in the grid cell and the
          thumbnail. Open-source imgproxy keeps no result cache, so every load waits for a fresh
          transform of the 5272px source. A CDN in front of it would cache those; none was in this
          benchmark.
        </p>
        <p>
          On the laptop, next/image takes 662–754 ms because it downloads 559–665 KB. micro-image on
          its own proxy is faster in every cell there, including the full-width one that is too
          small.
        </p>
      </Section>

      <Section title="JavaScript: 1.7 KB gzip">
        <p>
          The component&apos;s own code, bundled with rolldown 1.2.1 from a one-image app, minified,
          with React left out.
        </p>
        <Table
          head={["Package", "Minified", "gzip", "brotli"]}
          rows={[
            ["@micro-image/image (main, ca28f53)", "4.0 KB", "1.7 KB", "1.6 KB"],
            ["next/image (Next.js 16.2.12)", "17.9 KB", "6.5 KB", "5.8 KB"],
            ["@unpic/react 1.0.2", "23.9 KB", "7.8 KB", "7.1 KB"],
          ]}
        />
        <p>
          The next/image number includes Next.js modules, such as its head manager, that a Next app
          may already load. Most of @unpic/react is URL code for every CDN it supports, which it
          bundles so it can detect the CDN from the image URL.
        </p>
      </Section>

      <Section title="Proxy CPU: imgproxy is cheaper on every format">
        <p>
          CPU per cold transform, imgproxy 4.0.26 against micro-image&apos;s proxy (Node 24, sharp
          0.35.3), both on the same three cores of a 4-vCPU machine, 3 concurrent requests. Median
          of 3 rounds. imgproxy is set to the same quality per format and the same AVIF effort as
          micro-image.
        </p>
        <Table
          head={[
            "Transform",
            "micro-image CPU",
            "imgproxy CPU",
            "micro-image size",
            "imgproxy size",
          ]}
          rows={[
            ["1600px JPEG → 400w JPEG", "24.2 ms", "9.5 ms", "9,032 B", "9,666 B"],
            ["1600px JPEG → 400w WebP", "28.8 ms", "20.4 ms", "5,774 B", "5,956 B"],
            ["1600px JPEG → 400w AVIF", "79.0 ms", "45.7 ms", "4,256 B", "4,358 B"],
            ["800px PNG → 400w PNG", "35.0 ms", "33.0 ms", "178,440 B", "178,632 B"],
            ["5272px photo → 1200w JPEG", "346 ms", "274 ms", "92,711 B", "114,687 B"],
            ["5272px photo → 1200w WebP", "390 ms", "366 ms", "76,760 B", "72,910 B"],
          ]}
        />
        <p>
          micro-image encodes JPEG with mozjpeg: 2.5× the CPU for a 7% smaller thumbnail, and 1.3×
          the CPU for a 19% smaller photo. The AVIF gap is how sharp&apos;s bundled libaom is
          compiled (optimized for size, not speed); swapping that build into imgproxy made it as
          slow as micro-image in a November test. Peak resident memory was 897 MB for micro-image
          and 374 MB for imgproxy.
        </p>
        <p>
          On a repeated request, micro-image&apos;s proxy answers from its cache. Open-source
          imgproxy has no result cache and transforms again.
        </p>
      </Section>

      <Section title="How this was measured">
        <ul className="list-disc pl-6 flex flex-col gap-1">
          <li>
            Browser numbers: Chromium 158, one machine, 2026-12-03, commit ca28f53. Median of 3
            loads after a warm-up, throttled to 10 Mbps and 40 ms latency. All rows share one proxy
            and one source photo. The next/image AVIF row is the same page built with images.formats
            set in next.config.js. The imgproxy row needs an imgproxy running beside the benchmark:
            set BENCH_IMGPROXY_URL and add shipped-imgproxy to BENCH_STRATEGIES.
          </li>
          <li>
            Proxy numbers: same day and commit, loopback origin, a Go load generator on the fourth
            core. Each cold request has a unique source URL, so neither proxy serves from a cache.
          </li>
          <li>
            The browser benchmark is in the repository: npm run build, then npm run benchmark -w
            @micro-image/docs. The proxy comparison harness is not in the repository yet.
          </li>
        </ul>
      </Section>

      <Section title="Not measured">
        <ul className="list-disc pl-6 flex flex-col gap-1">
          <li>Safari and Firefox. The machine that ran these has neither.</li>
          <li>The build plugin, and the inline placeholder it adds.</li>
          <li>
            astro:assets in the browser. Like @unpic/react, it derives sizes from the image&apos;s
            width prop.
          </li>
          <li>@unpic/react on a CDN or on ipx; only its Next.js entry was measured.</li>
          <li>micro-image on ipx, and on imgproxy behind a CDN.</li>
          <li>
            Image quality in the browser tables. The tables compare the settings each tool ships,
            not equal quality. The equal-quality numbers come from a separate run that scores each
            file with SSIMULACRA2 (ssimulacra2_rs 0.5.2) against a lossless resize. It encodes with
            each tool&apos;s own sharp, and with next/image&apos;s own optimizer. A second metric,
            butteraugli, rates micro-image less well: 0.94× next/image&apos;s AVIF bytes at 1920w on
            the photo instead of 0.81×.
          </li>
          <li>
            Real network latency to an origin. Both benchmarks fetch the source over loopback.
          </li>
          <li>
            Cloudinary and imgix. Without an account, the numbers would come from their own pages.
          </li>
        </ul>
      </Section>
    </>
  );
}
