// Read-only load test: N concurrent signed-out users browsing /marketplace for D seconds.
// Each "visit" = GET /marketplace (HTML) then GET the public listings API call the page makes.
const BASE = process.env.TARGET || "https://agricoop-marketplace-final-capstone.vercel.app";
const USERS = Number(process.env.USERS || 50), SECONDS = Number(process.env.SECONDS || 120);
const listUrl = `${BASE}/api/trpc/marketplace.list?input=${encodeURIComponent(JSON.stringify({ json: { sort: "asc" } }))}`;
const lat = { page: [], api: [] }; let ok = 0, errors = 0; const codes = {};
const end = Date.now() + SECONDS * 1000;
async function hit(kind, url) {
  const t = performance.now();
  try {
    const r = await fetch(url, { headers: { "user-agent": "agricoop-loadtest/1.0", accept: kind === "page" ? "text/html" : "application/json" } });
    await r.arrayBuffer();
    lat[kind].push(performance.now() - t); codes[r.status] = (codes[r.status] || 0) + 1;
    if (r.status >= 200 && r.status < 400) ok++; else errors++;
  } catch (e) { errors++; codes.network = (codes.network || 0) + 1; }
}
const THINK = Number(process.env.THINK_MS || 0);
const pause = () => THINK ? new Promise(r => setTimeout(r, THINK / 2 + Math.random() * THINK)) : null;
async function user() { while (Date.now() < end) { await hit("page", `${BASE}/marketplace`); await hit("api", listUrl); await pause(); } }
const started = Date.now();
await Promise.all(Array.from({ length: USERS }, user));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]) : null; };
const all = [...lat.page, ...lat.api]; const secs = (Date.now() - started) / 1000;
console.log(JSON.stringify({ target: BASE, users: USERS, seconds: Math.round(secs), requests: ok + errors, rps: +((ok + errors) / secs).toFixed(1), errorRate: +(errors / (ok + errors) * 100).toFixed(2) + "%", statusCodes: codes,
  p50: pct(all, 50), p95: pct(all, 95), p99: pct(all, 99), page: { p50: pct(lat.page, 50), p95: pct(lat.page, 95) }, api: { p50: pct(lat.api, 50), p95: pct(lat.api, 95) } }, null, 1));
