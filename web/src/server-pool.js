/*
 * Veyra server pool: the list of VeyraServer origins this browser may use.
 *
 * Sources, in trust order:
 *   1. config/boot.json (deployed with the static site)
 *   2. the device pool, edited in Admin > Servers (stored in localStorage)
 *   3. the published list (/api/servers) fetched from an origin that already
 *      passed the health probe
 *
 * Modes: "auto" (priority / round-robin over healthy servers), "pinned" (one
 * chosen server first), "local" (this machine's own VeyraServer first).
 */
import { normalizeApiUrl } from "./api-endpoints.js";

export const POOL_KEY = "veyra-server-pool";
export const PUBLISHED_KEY = "veyra-server-published";
export const SERVER_KINDS = {
  render: "Render", fly: "Fly.io", railway: "Railway", koyeb: "Koyeb",
  vps: "VPS / home server", cloudflare: "Cloudflare Worker", custom: "Custom"
};
export const DEFAULT_LOCAL_URL = "http://localhost:10000";

const isLoopback = url => { try { return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname); } catch { return false; } };

export function emptyPool() {
  return { mode: "auto", pinned: "", localUrl: DEFAULT_LOCAL_URL, strategy: "priority", servers: [] };
}

export function sanitizePool(raw) {
  const base = emptyPool();
  if (!raw || typeof raw !== "object") return base;
  const seen = new Set();
  const servers = (Array.isArray(raw.servers) ? raw.servers : []).map((s, i) => {
    const url = normalizeApiUrl(s?.url);
    if (!url || seen.has(url)) return null;
    seen.add(url);
    let host = ""; try { host = new URL(url).hostname; } catch {}
    return {
      id: String(s.id || `srv-${i}-${host}`).replace(/[^\w.-]/g, "").slice(0, 48),
      name: String(s.name || host).slice(0, 60),
      url,
      kind: s.kind in SERVER_KINDS ? s.kind : "custom",
      enabled: s.enabled !== false,
      priority: Number.isFinite(Number(s.priority)) ? Number(s.priority) : (i + 1) * 10
    };
  }).filter(Boolean).slice(0, 50);
  const localUrl = normalizeApiUrl(raw.localUrl);
  return {
    mode: ["auto", "pinned", "local"].includes(raw.mode) ? raw.mode : "auto",
    pinned: String(raw.pinned || ""),
    localUrl: localUrl && isLoopback(localUrl) ? localUrl : DEFAULT_LOCAL_URL,
    strategy: raw.strategy === "round-robin" ? "round-robin" : "priority",
    servers
  };
}

function read(storage, key) {
  try { return JSON.parse(storage?.getItem?.(key) || "null"); } catch { return null; }
}

export function loadPool(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  return sanitizePool(read(storage, POOL_KEY));
}
export function savePool(pool, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const clean = sanitizePool(pool);
  try { storage?.setItem?.(POOL_KEY, JSON.stringify(clean)); } catch {}
  return clean;
}
export function loadPublished(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  const raw = read(storage, PUBLISHED_KEY);
  const list = sanitizePool({ servers: raw?.servers }).servers.filter(s => s.enabled && !isLoopback(s.url));
  return { strategy: raw?.strategy === "round-robin" ? "round-robin" : "priority", servers: list };
}

/** Order the pool's usable URLs by priority. */
export function poolUrls(pool) {
  return pool.servers.filter(s => s.enabled).sort((a, b) => a.priority - b.priority).map(s => s.url);
}

/**
 * Apply the device pool to the boot.json candidates.
 * Returns { primary, fallbacks, rotate } with no duplicates.
 */
export function composeCandidates({ bootPrimary, bootFallbacks = [], pool, published }) {
  const extras = [...poolUrls(pool), ...(published?.servers || []).map(s => s.url)];
  let head = [];
  if (pool.mode === "local" && pool.localUrl) head = [pool.localUrl];
  else if (pool.mode === "pinned") {
    const pinned = pool.servers.find(s => s.id === pool.pinned && s.enabled);
    if (pinned) head = [pinned.url];
  }
  const all = [...new Set([...head, bootPrimary, ...bootFallbacks, ...extras].filter(Boolean))];
  return {
    primary: all[0] || bootPrimary,
    fallbacks: all.slice(1),
    rotate: pool.mode === "auto" && (pool.strategy === "round-robin" || published?.strategy === "round-robin" && !pool.servers.length)
  };
}

/** Fetch /api/servers from a healthy origin and cache it. Never throws. */
export async function refreshPublishedServers(api, { fetchImpl = typeof fetch !== "undefined" ? fetch : null, storage = typeof localStorage !== "undefined" ? localStorage : null, timeoutMs = 4000 } = {}) {
  const base = normalizeApiUrl(api);
  if (!base || !fetchImpl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetchImpl(`${base}/api/servers`, { cache: "no-store", credentials: "omit", headers: { accept: "application/json" }, signal: controller.signal });
    if (!r.ok) return null;
    const data = JSON.parse((await r.text()).slice(0, 65536));
    if (!data?.ok || !Array.isArray(data.servers)) return null;
    const value = { strategy: data.strategy, servers: sanitizePool({ servers: data.servers }).servers, fetchedAt: Date.now() };
    try { storage?.setItem?.(PUBLISHED_KEY, JSON.stringify(value)); } catch {}
    return value;
  } catch { return null; } finally { clearTimeout(timer); }
}
