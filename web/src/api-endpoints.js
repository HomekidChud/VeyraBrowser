/*
 * Veyra backend discovery and failover.
 *
 * The static app can outlive any single API host. `config/boot.json` declares
 * the primary API plus any fallback origins. Before the app boots, we probe
 * `/health` on every configured origin and use the first healthy one. If a
 * fallback exists, a failed request can move the browser to it and reload the
 * shell. The list is deliberately explicit: Veyra never forwards credentials
 * to an origin that was not configured in the deployment.
 */

import { loadPool, loadPublished, composeCandidates, refreshPublishedServers } from "./server-pool.js";

export const DEFAULT_API = "https://veyraserver-xscy.onrender.com";
export const API_ENDPOINT_STORAGE_KEY = "veyra-api-endpoint";
export const API_FAILOVER_AT_KEY = "veyra-api-failover-at";

function loopbackHost(hostname) {
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(String(hostname || "").toLowerCase());
}

/** Normalize one explicitly configured API origin. Returns "" when invalid. */
export function normalizeApiUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const u = new URL(value);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) return "";
    if (u.protocol === "http:" && !loopbackHost(u.hostname)) return "";
    return u.href.replace(/\/$/, "");
  } catch {
    return "";
  }
}

/** Read the optional normal-user server choice before the main app imports. */
export function readUserServerConfig(storage = typeof localStorage !== "undefined" ? localStorage : null) {
  let raw = null;
  try { raw = JSON.parse(storage?.getItem?.("veyra-settings") || "null"); } catch {}
  const mode = ["automatic", "custom", "local"].includes(raw?.serverMode) ? raw.serverMode : "automatic";
  if (mode === "local") {
    const api = normalizeApiUrl(raw?.localServerUrl || "http://localhost:10000");
    return api ? { mode, api, browser: normalizeApiUrl(raw?.localBrowserUrl) || api } : { mode: "automatic", api: "", browser: "" };
  }
  if (mode === "custom") {
    const api = normalizeApiUrl(raw?.customServerUrl);
    return api ? { mode, api, browser: normalizeApiUrl(raw?.customBrowserUrl) || api } : { mode: "automatic", api: "", browser: "" };
  }
  return { mode, api: "", browser: "" };
}

export function parseEndpointList(raw) {
  if (Array.isArray(raw)) return unique(raw.map(normalizeApiUrl));
  return unique(String(raw || "").split(/[\s,]+/).map(normalizeApiUrl));
}

function unique(values) {
  const seen = new Set();
  return values.filter(value => {
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function storageGet(storage, key) {
  try { return storage?.getItem?.(key) || ""; } catch { return ""; }
}

function storageSet(storage, key, value) {
  try { storage?.setItem?.(key, value); } catch {}
}

function bootParam(search, name) {
  try {
    const top = new URLSearchParams(search || "");
    if (top.has(name)) return top.get(name);
    const route = top.get("veyra_route");
    if (!route || !route.includes("?")) return "";
    return new URLSearchParams(route.slice(route.indexOf("?") + 1).split("#")[0]).get(name) || "";
  } catch {
    return "";
  }
}

function localHint(locationLike) {
  try {
    if (!loopbackHost(locationLike?.hostname)) return "";
    const hint = normalizeApiUrl(bootParam(locationLike?.search, "veyra_api"));
    if (!hint) return "";
    return loopbackHost(new URL(hint).hostname) ? hint : "";
  } catch {
    return "";
  }
}

function metaContent(doc, name) {
  try { return doc?.querySelector?.(`meta[name="${name}"]`)?.content || ""; } catch { return ""; }
}

function positiveNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Load the deployment's backend list. `boot.json` is preferred; meta tags are
 * an emergency fallback for hosts that cannot update the static config.
 */
export async function loadFailoverConfig({
  doc = typeof document !== "undefined" ? document : null,
  locationLike = typeof location !== "undefined" ? location : null,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  baseUrl = doc?.baseURI || "https://veyra.invalid/",
  bootTimeoutMs = 2500
} = {}) {
  let boot = {};
  if (fetchImpl) {
    try {
      const bootUrl = new URL("config/boot.json", baseUrl).href;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), bootTimeoutMs);
      try {
        const response = await fetchImpl(bootUrl, {
          cache: "default", headers: { accept: "application/json" }, signal: controller.signal
        });
        if (response.ok) {
          const type = response.headers?.get?.("content-type") || "";
          if (!type || /json/i.test(type)) boot = await response.json();
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {}
  }
  const hinted = localHint(locationLike);
  const user = readUserServerConfig(storage);
  const primary = normalizeApiUrl(hinted || user.api || boot.apiBase || metaContent(doc, "veyra-api") || DEFAULT_API) || DEFAULT_API;
  const bootFallbacks = unique([
    ...parseEndpointList(boot.apiFallbacks),
    ...parseEndpointList(metaContent(doc, "veyra-api-fallbacks"))
  ]).filter(url => url !== primary);
  // A loopback hint (?veyra_api=) always wins; otherwise apply the device server pool.
  const composed = hinted || user.api
    ? { primary, fallbacks: bootFallbacks, rotate: false }
    : composeCandidates({ bootPrimary: primary, bootFallbacks, pool: loadPool(storage), published: loadPublished(storage) });
  const failover = boot.apiFailover && typeof boot.apiFailover === "object" ? boot.apiFailover : {};
  return {
    primary: composed.primary,
    fallbacks: composed.fallbacks,
    rotate: composed.rotate,
    enabled: failover.enabled !== false,
    timeoutMs: positiveNumber(failover.probeTimeoutMs, 2500, 500, 15000),
    cooldownMs: positiveNumber(failover.cooldownMs, 30000, 1000, 300000)
  };
}

/** A health response must be JSON from Veyra, not a host's HTML error page. */
export async function probeApiEndpoint(api, { fetchImpl = fetch, timeoutMs = 2500 } = {}) {
  const base = normalizeApiUrl(api);
  if (!base || !fetchImpl) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${base}/health`, {
      cache: "no-store", credentials: "omit", redirect: "follow",
      headers: { accept: "application/json" }, signal: controller.signal
    });
    if (!response.ok) return false;
    const type = response.headers?.get?.("content-type") || "";
    if (type && !/json/i.test(type)) return false;
    const text = (await response.text()).slice(0, 8192);
    const data = JSON.parse(text);
    return data?.ok === true && (data.api === undefined || data.api === "veyra");
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function setActiveApi(api, storage) {
  const normalized = normalizeApiUrl(api);
  if (!normalized) return "";
  try { globalThis.__VEYRA_API__ = normalized; } catch {}
  storageSet(storage, API_ENDPOINT_STORAGE_KEY, normalized);
  return normalized;
}

/** Choose the first healthy backend in configured priority order. */
export async function selectApiEndpoint({
  doc = typeof document !== "undefined" ? document : null,
  locationLike = typeof location !== "undefined" ? location : null,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  config = null
} = {}) {
  const cfg = config || await loadFailoverConfig({ doc, locationLike, storage, fetchImpl });
  const candidates = [cfg.primary, ...cfg.fallbacks].filter(Boolean);
  if (!cfg.enabled || !fetchImpl) {
    try { globalThis.__VEYRA_API_READY__ = null; } catch {}
    return setActiveApi(cfg.primary, storage);
  }
  // Probe even a single configured backend. Without this, a suspended primary
  // would boot the gate and look like an access-policy failure instead of a
  // clean "all servers are down" state.
  // Probe in priority order and stop at the first healthy backend. Probing
  // every candidate in parallel logs CORS/network errors for backups that are
  // unreachable from this network, even though the primary answered.
  let healthyList;
  if (cfg.rotate) {
    const probes = await Promise.all(candidates.map(api => probeApiEndpoint(api, { fetchImpl, timeoutMs: cfg.timeoutMs })));
    healthyList = candidates.filter((_, index) => probes[index]);
  } else {
    healthyList = [];
    for (const api of candidates) {
      if (await probeApiEndpoint(api, { fetchImpl, timeoutMs: cfg.timeoutMs })) { healthyList.push(api); break; }
    }
  }
  let healthy = healthyList[0];
  if (cfg.rotate && healthyList.length > 1) {
    // Rotation: stay on this tab's previous pick while it is healthy, otherwise pick a random healthy server.
    let session = null; try { session = typeof sessionStorage !== "undefined" ? sessionStorage : null; } catch {}
    const prev = storageGet(session, "veyra-api-rotation-pick");
    healthy = healthyList.includes(prev) ? prev : healthyList[Math.floor(Math.random() * healthyList.length)];
    storageSet(session, "veyra-api-rotation-pick", healthy);
  }
  try { globalThis.__VEYRA_API_READY__ = Boolean(healthy); } catch {}
  if (healthy) void refreshPublishedServers(healthy, { fetchImpl, storage });
  return setActiveApi(healthy || cfg.primary, storage);
}

/**
 * Wait for a sleeping backend instead of treating it as dead.
 *
 * A hosted instance that has been idle takes tens of seconds to answer its
 * first request, which is far longer than the health probe's timeout. Giving up
 * after one probe turned a normal cold start into the "all servers are down"
 * screen and a reload loop. This keeps probing with a growing timeout until the
 * deployment's deadline, and reports the first origin that answers.
 */
export async function waitForHealthyEndpoint(config, {
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  deadlineMs = 75_000,
  now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
} = {}) {
  const cfg = config;
  if (!cfg) return "";
  if (!cfg.enabled) {
    try { globalThis.__VEYRA_API_READY__ = null; } catch {}
    return setActiveApi(cfg.primary, storage);
  }
  if (!fetchImpl) return "";
  const candidates = [cfg.primary, ...cfg.fallbacks].filter(Boolean);
  if (!candidates.length) return "";
  const started = now();
  for (let attempt = 1; ; attempt += 1) {
    const remaining = deadlineMs - (now() - started);
    if (remaining <= 0) break;
    // A cold instance answers slowly, so each retry gets more room.
    const timeoutMs = Math.min(Math.max(cfg.timeoutMs, 1000) * Math.min(attempt, 8), remaining);
    for (const api of candidates) {
      if (await probeApiEndpoint(api, { fetchImpl, timeoutMs })) {
        try { globalThis.__VEYRA_API_READY__ = true; } catch {}
        return setActiveApi(api, storage);
      }
    }
    const pause = Math.min(5000, 400 * attempt);
    if (deadlineMs - (now() - started) <= pause) break;
    await sleep(pause);
  }
  try { globalThis.__VEYRA_API_READY__ = false; } catch {}
  return "";
}

/** Find a healthy origin other than `current`; used after a network failure. */
export async function findAlternativeApi(current, {
  doc = typeof document !== "undefined" ? document : null,
  locationLike = typeof location !== "undefined" ? location : null,
  storage = typeof localStorage !== "undefined" ? localStorage : null,
  fetchImpl = typeof fetch !== "undefined" ? fetch : null,
  config = null
} = {}) {
  const cfg = config || await loadFailoverConfig({ doc, locationLike, storage, fetchImpl });
  if (!cfg.enabled || !fetchImpl) return "";
  const currentApi = normalizeApiUrl(current);
  const candidates = [cfg.primary, ...cfg.fallbacks].filter(api => api && api !== currentApi);
  if (!candidates.length) return "";
  const probes = await Promise.all(candidates.map(api => probeApiEndpoint(api, {
    fetchImpl, timeoutMs: cfg.timeoutMs
  })));
  return candidates.find((_, index) => probes[index]) || "";
}

/** Prevent a reload loop when every configured backend is unavailable. */
export function canAttemptFailover({ storage = typeof sessionStorage !== "undefined" ? sessionStorage : null, now = Date.now(), cooldownMs = 30000 } = {}) {
  const last = Number(storageGet(storage, API_FAILOVER_AT_KEY)) || 0;
  if (last && now - last < cooldownMs) return false;
  storageSet(storage, API_FAILOVER_AT_KEY, String(now));
  return true;
}

export function getActiveApi({ storage = typeof localStorage !== "undefined" ? localStorage : null } = {}) {
  try {
    const live = normalizeApiUrl(globalThis.__VEYRA_API__);
    if (live) return live;
  } catch {}
  return normalizeApiUrl(storageGet(storage, API_ENDPOINT_STORAGE_KEY)) || DEFAULT_API;
}
