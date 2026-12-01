// Server pool for the extension. Mirrors the browser app's pool (web/src/server-pool.js):
// priority failover or round-robin over healthy servers, plus a local-server mode.
export const DEFAULT_API = "https://veyraserver-xscy.onrender.com";
export const DEFAULT_LOCAL = "http://localhost:10000";
export const KINDS = ["render", "fly", "railway", "koyeb", "vps", "cloudflare", "custom"];

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]", "::1"];

export function normalizeApi(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return "";
    if (u.protocol === "http:" && !LOOPBACK.includes(u.hostname)) return "";
    return u.href.replace(/\/$/, "");
  } catch { return ""; }
}

export function defaultSettings() {
  return { mode: "auto", strategy: "priority", pinned: "", localUrl: DEFAULT_LOCAL, servers: [], frontend: "", syncBoot: true };
}

export function sanitize(raw) {
  const d = defaultSettings();
  if (!raw || typeof raw !== "object") return d;
  const seen = new Set();
  const servers = (Array.isArray(raw.servers) ? raw.servers : []).flatMap((s, i) => {
    const url = normalizeApi(s?.url);
    if (!url || seen.has(url)) return [];
    seen.add(url);
    return [{
      id: String(s.id || `srv-${i}`).replace(/[^\w.-]/g, "").slice(0, 48),
      name: String(s.name || new URL(url).hostname).slice(0, 60), url,
      kind: KINDS.includes(s.kind) ? s.kind : "custom", enabled: s.enabled !== false,
      priority: Number.isFinite(Number(s.priority)) ? Number(s.priority) : (i + 1) * 10
    }];
  }).slice(0, 50);
  const local = normalizeApi(raw.localUrl);
  return {
    mode: ["auto", "pinned", "local"].includes(raw.mode) ? raw.mode : "auto",
    strategy: raw.strategy === "round-robin" ? "round-robin" : "priority",
    pinned: String(raw.pinned || ""),
    localUrl: local && LOOPBACK.includes(new URL(local).hostname) ? local : DEFAULT_LOCAL,
    servers, frontend: String(raw.frontend || ""), syncBoot: raw.syncBoot !== false
  };
}

/** Ordered candidate list: local/pinned first, then boot servers, then user servers. */
export function candidates(settings, boot = { apiBase: DEFAULT_API, apiFallbacks: [] }) {
  const own = settings.servers.filter(s => s.enabled).sort((a, b) => a.priority - b.priority).map(s => s.url);
  const bootList = [normalizeApi(boot.apiBase) || DEFAULT_API, ...(boot.apiFallbacks || []).map(normalizeApi)].filter(Boolean);
  let head = [];
  if (settings.mode === "local") head = [settings.localUrl];
  else if (settings.mode === "pinned") {
    const p = settings.servers.find(s => s.id === settings.pinned && s.enabled);
    if (p) head = [p.url];
  }
  return [...new Set([...head, ...bootList, ...own])];
}

export async function probe(api, { fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  const base = normalizeApi(api);
  if (!base) return { ok: false, ms: 0 };
  const ctl = new AbortController();
  const t0 = Date.now();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(`${base}/health`, { cache: "no-store", credentials: "omit", headers: { accept: "application/json" }, signal: ctl.signal });
    if (!r.ok) return { ok: false, ms: Date.now() - t0 };
    const data = JSON.parse((await r.text()).slice(0, 8192));
    return { ok: data?.ok === true && (data.api === undefined || data.api === "veyra"), ms: Date.now() - t0 };
  } catch { return { ok: false, ms: Date.now() - t0 }; } finally { clearTimeout(timer); }
}

/** Probe all candidates and pick one. Returns { active, results: [{url, ok, ms}] }. */
export async function choose(settings, boot, opts = {}) {
  const list = candidates(settings, boot);
  const results = await Promise.all(list.map(async url => ({ url, ...(await probe(url, opts)) })));
  const healthy = results.filter(r => r.ok);
  let active = healthy[0]?.url || "";
  if (settings.strategy === "round-robin" && settings.mode === "auto" && healthy.length > 1) {
    const prev = opts.previous;
    active = healthy.some(h => h.url === prev) ? prev : healthy[Math.floor(Math.random() * healthy.length)].url;
  }
  return { active, results };
}
