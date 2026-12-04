// Flutter spike harness: origin, link throttle, plan and result collection.
//
//   node bench-server.mjs <origin-dir> <results.jsonl> [iterations]
//
// Ports:
//   7101  origin: serves <origin-dir>, ignores the query string
//   7102  micro-image proxy (started separately: apps/cache/dist/index.js)
//   7100  what the app talks to. /t/<profile>/o/<file> goes to the origin,
//         /t/<profile>/p/<path> goes to the proxy, both through the same
//         simulated link. /plan, /result and /done are control endpoints and
//         are not throttled.
//
// The link model: half an RTT before the request reaches the server, half an
// RTT before the first response byte reaches the app, then the body paced at
// the profile's bandwidth. The app reuses one keep-alive connection to 7100
// for every variant, so no variant pays a handshake the other does not.
// Proxy-to-origin is unthrottled (a datacenter link).
import { createServer, request as httpRequest } from "node:http";
import { readFile, appendFile } from "node:fs/promises";
import { join, basename } from "node:path";

const [originDir, resultsPath, iterationsArg] = process.argv.slice(2);
if (!originDir || !resultsPath) {
  console.error("usage: node bench-server.mjs <origin-dir> <results.jsonl> [iterations]");
  process.exit(2);
}
const iterations = Number(iterationsArg ?? 10);

const ORIGIN_PORT = 7101;
const PROXY_PORT = 7102;
const LINK_PORT = 7100;
const ORIGIN = `http://127.0.0.1:${ORIGIN_PORT}`;

/** Kbps and ms. `slow4g` is Lighthouse's mobile preset; `4g` is WebPageTest's. */
const profiles = {
  local: { kbps: Infinity, rttMs: 0 },
  "4g": { kbps: 9000, rttMs: 170 },
  slow4g: { kbps: 1638.4, rttMs: 150 },
};

/** Intrinsic widths, passed by hand because the proxy has no `?meta` yet. */
const sources = [
  { file: "neom-landscape.jpg", width: 5272 },
  { file: "skin-portrait.jpg", width: 3212 },
  { file: "ice-sky.jpg", width: 1500 },
];

/** Physical pixels: a full-width phone image at 3x, and a half-width tile at 3x. */
const targets = [1170, 540];

/** The `<Image>` ladder (image.component.tsx): 100px steps, 1900 ceiling, capped at intrinsic. */
function ladderWidth(target, intrinsic) {
  const top = Math.min(intrinsic, 1900);
  for (let w = 100; w < top; w += 100) if (w >= target) return w;
  return top;
}

/** The `micro-image` provider grammar (providers/micro-image.ts). */
function proxyPath(src, width) {
  return `/cache?image=${encodeURIComponent(src)}&width=${width}&format=webp`;
}

function buildPlan() {
  const cases = [];
  let n = 0;
  for (let i = 0; i < iterations; i++) {
    for (const profile of (process.env.PROFILES ?? "local,4g,slow4g").split(",")) {
      for (const s of sources) {
        for (const target of targets) {
          const base = `http://127.0.0.1:${LINK_PORT}/t/${profile}`;
          const rung = ladderWidth(target, s.width);
          const common = { iteration: i, profile, source: s.file, target };
          cases.push(
            { ...common, variant: "plain", url: `${base}/o/${s.file}` },
            {
              ...common,
              variant: "cacheWidth",
              url: `${base}/o/${s.file}`,
              cacheWidth: Math.min(target, s.width),
            },
            {
              ...common,
              variant: "proxy-warm",
              rung,
              url: `${base}/p${proxyPath(`${ORIGIN}/${s.file}`, rung)}`,
            },
            {
              // As proxy-warm, but the widget first fetches intrinsic size from a
              // `?meta`-style JSON endpoint over the same link, as it would when the
              // caller passes no aspect ratio.
              ...common,
              variant: "proxy-meta",
              rung,
              metaUrl: `${base}/m/${s.file}`,
              url: `${base}/p${proxyPath(`${ORIGIN}/${s.file}`, rung)}`,
            },
            {
              ...common,
              variant: "proxy-cold",
              rung,
              // A unique source query misses both proxy caches; the origin ignores it.
              url: `${base}/p${proxyPath(`${ORIGIN}/${s.file}?run=${n++}`, rung)}`,
            }
          );
        }
      }
    }
  }
  return cases.map((c, id) => ({ id: String(id), ...c }));
}

const plan = buildPlan();
const bytesByCase = new Map();
const statusByCase = new Map();

// Warm every proxy-warm URL once, unthrottled, before the app starts.
async function primeProxy() {
  const seen = new Set();
  for (const c of plan) {
    if (c.variant !== "proxy-warm" || seen.has(c.url)) continue;
    seen.add(c.url);
    const path = c.url.replace(/^.*?\/p\//, "/");
    const res = await fetch(`http://localhost:${PROXY_PORT}${path}`, {
      headers: { accept: "image/webp" },
    });
    await res.arrayBuffer();
    if (!res.ok) throw new Error(`prime ${path}: ${res.status}`);
  }
  console.log(`primed ${seen.size} proxy urls`);
}

createServer(async (req, res) => {
  const name = basename(new URL(req.url, ORIGIN).pathname);
  try {
    const body = await readFile(join(originDir, name));
    res.writeHead(200, { "content-type": "image/jpeg", "content-length": body.length });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(ORIGIN_PORT, "127.0.0.1");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function paced(res, chunks, kbps) {
  if (kbps === Infinity) {
    for (const c of chunks) res.write(c);
    return res.end();
  }
  const bytesPerMs = (kbps * 1000) / 8 / 1000;
  const start = performance.now();
  let sent = 0;
  for (const chunk of chunks) {
    for (let off = 0; off < chunk.length; off += 16384) {
      const piece = chunk.subarray(off, off + 16384);
      sent += piece.length;
      const due = start + sent / bytesPerMs;
      const wait = due - performance.now();
      if (wait > 0) await sleep(wait);
      res.write(piece);
    }
  }
  res.end();
}

function forward(req, res, port, path, profile, caseId) {
  const upstream = httpRequest(
    {
      host: port === PROXY_PORT ? "localhost" : "127.0.0.1",
      port,
      path,
      method: "GET",
      headers: { accept: req.headers.accept ?? "*/*" },
    },
    (up) => {
      const chunks = [];
      up.on("data", (c) => chunks.push(c));
      up.on("end", async () => {
        const total = chunks.reduce((a, c) => a + c.length, 0);
        if (caseId) {
          bytesByCase.set(caseId, (bytesByCase.get(caseId) ?? 0) + total);
          statusByCase.set(caseId, up.statusCode);
        }
        await sleep(profile.rttMs / 2);
        res.writeHead(up.statusCode, {
          "content-type": up.headers["content-type"] ?? "application/octet-stream",
          "content-length": total,
          "cache-control": "no-store",
        });
        await paced(res, chunks, profile.kbps);
      });
    }
  );
  upstream.on("error", (e) => res.writeHead(502).end(String(e)));
  upstream.end();
}

async function readBody(req) {
  const parts = [];
  for await (const p of req) parts.push(p);
  return Buffer.concat(parts).toString();
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${LINK_PORT}`);

  if (url.pathname === "/plan") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(plan));
  }
  if (url.pathname === "/result" && req.method === "POST") {
    const r = JSON.parse(await readBody(req));
    const c = plan[Number(r.id)];
    const row = {
      ...c,
      ...r,
      bytes: bytesByCase.get(r.id) ?? null,
      status: statusByCase.get(r.id),
    };
    delete row.url;
    delete row.metaUrl;
    await appendFile(resultsPath, JSON.stringify(row) + "\n");
    if (Number(r.id) % 20 === 0) console.log(`${r.id}/${plan.length}`);
    return res.writeHead(204).end();
  }
  if (url.pathname === "/done") {
    res.writeHead(204).end();
    console.log("done");
    setTimeout(() => process.exit(0), 100);
    return;
  }

  const m = url.pathname.match(/^\/t\/([^/]+)\/([opm])(\/.*)$/);
  const profile = m && profiles[m[1]];
  if (!profile) return res.writeHead(404).end();

  await sleep(profile.rttMs / 2);
  const caseId = req.headers["x-case"];
  if (m[2] === "m") {
    // A stand-in for a warm `?meta` response: the size is known, the JSON is tiny.
    const s = sources.find((x) => x.file === basename(m[3]));
    const body = JSON.stringify({ src: s.file, width: s.width, height: 0, placeholder: null });
    await sleep(profile.rttMs / 2);
    res.writeHead(200, { "content-type": "application/json", "content-length": body.length });
    return paced(res, [Buffer.from(body)], profile.kbps);
  }
  if (m[2] === "o") forward(req, res, ORIGIN_PORT, m[3], profile, caseId);
  else forward(req, res, PROXY_PORT, m[3] + url.search, profile, caseId);
}).listen(LINK_PORT, "127.0.0.1", async () => {
  await primeProxy();
  console.log(`ready: ${plan.length} cases`);
});
