import { toast, clearNotifications } from "./notifications.js?v=2";
import { APPEARANCE, STUDIO_LOCAL_KEYS } from "./studio-model.js?v=3";
import { canAttemptFailover, findAlternativeApi, readUserServerConfig } from "./api-endpoints.js?v=8.48.2-challenge";
export { toast, clearNotifications };

export function bootParam(name) {
  try {
    const top = new URLSearchParams(location.search);
    if (top.has(name)) return top.get(name);
    const r = top.get("veyra_route"); if (!r || !r.includes("?")) return null;
    return new URLSearchParams(r.slice(r.indexOf("?") + 1).split("#")[0]).get(name);
  } catch { return null; }
}

const DEFAULT_API = "https://veyraserver-xscy.onrender.com";
const DEFAULT_BROWSER_API = "https://veyra-browser-lane.onrender.com";
function deploymentApi() {
  try {
    const localPage = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const hinted = localPage ? (bootParam("veyra_api") || "") : "";
    const selected = String(globalThis.__VEYRA_API__ || "").trim();
    const raw = selected || hinted || document.querySelector('meta[name="veyra-api"]')?.content || DEFAULT_API;
    const u = new URL(raw); if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error("invalid API metadata");
    if (hinted && !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) throw new Error("local API override must target loopback");
    return u.href.replace(/\/$/, "");
  } catch { return DEFAULT_API; }
}
export const API = deploymentApi();
export const BROWSER_API = (() => {
  try {
    const configured = readUserServerConfig();
    if (configured.browser && configured.mode !== "automatic") return configured.browser;
    // Local development and testing need to point the browser lane at a local
    // server too; only loopback overrides are honoured, same rule as the API.
    const localPage = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    const hinted = localPage ? (bootParam("veyra_browser_api") || "") : "";
    const raw = hinted || document.querySelector('meta[name="veyra-browser-api"]')?.content || DEFAULT_BROWSER_API;
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error("invalid browser API metadata");
    if (hinted && !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) throw new Error("local browser API override must target loopback");
    return u.href.replace(/\/$/, "");
  } catch { return DEFAULT_BROWSER_API; }
})();
export const API_ORIGIN = (() => { try { return new URL(API).origin; } catch { return ""; } })();
// Lane-hosted tabs load their proxy documents from BROWSER_API, so their
// postMessage traffic carries the lane origin rather than API_ORIGIN.
export const BROWSER_API_ORIGIN = (() => { try { return new URL(BROWSER_API).origin; } catch { return ""; } })();
export const VERSION = "8.56.5";

export const CHROMIUM_TRY_DISABLED = false;
export const $ = id => document.getElementById(id);
export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => [...root.querySelectorAll(sel)];
export const rawFetch = window.fetch.bind(window);
// A session id names a session; the secret is what authorizes it. The server
// returns the secret only once, at creation, and every session route needs it.
// sessionStorage keeps it for this tab (including reloads) without exposing it
// to other tabs or to localStorage.
const SESSION_SECRET_PREFIX = "veyra-session-secret:";
export function rememberSessionSecret(sid, secret) {
  try {
    if (sid && secret) sessionStorage.setItem(SESSION_SECRET_PREFIX + String(sid), String(secret));
  } catch {}
}
export function forgetSessionSecret(sid) {
  try { if (sid) sessionStorage.removeItem(SESSION_SECRET_PREFIX + String(sid)); } catch {}
}
export function sessionSecretFor(sid) {
  try { return (sid && sessionStorage.getItem(SESSION_SECRET_PREFIX + String(sid))) || ""; } catch { return ""; }
}

export const APP_BASE = (() => {
  const raw = String(window.VEYRA_BASE || new URL("./", document.baseURI).pathname || "").trim().replace(/\\+/g, "/");
  if (!raw || raw === "/") return "";
  const withSlash = raw.startsWith("/") ? raw : "/" + raw;
  return withSlash.replace(/\/$/, "");
})();

export const hooks = {};

export function safeJsonParse(raw, fallback) { try { const v = JSON.parse(raw); return v == null ? fallback : v; } catch { return fallback; } }

export const INCOGNITO = (() => {
  const q = bootParam("incognito");
  try {
    if (q === "1") sessionStorage.setItem("veyra-incognito", "1");
    else if (q === "0") sessionStorage.removeItem("veyra-incognito");
    return sessionStorage.getItem("veyra-incognito") === "1";
  } catch { return q === "1"; }
})();
const EPHEMERAL_KEYS = new Set([
  "veyra-history", "veyra-downloads", "veyra-last-tabs", "veyra-auth", "veyra-notes",
  "veyra-settings", "veyra-bookmarks", "veyra-extensions", "veyra-dev-extensions",
  "veyra-tab-groups", "veyra-tab-state", "veyra-live-session", ...STUDIO_LOCAL_KEYS
]);
// Guest data is durable in this browser session, but must never share a
// namespace with another guest or with an account. sessionStorage gives each
// browser tab its own guest profile while surviving reloads in that tab.
const GUEST_KEYS = new Set([...EPHEMERAL_KEYS].filter(key => key !== "veyra-auth"));
function guestProfileId() {
  try {
    let id = sessionStorage.getItem("veyra-guest-profile-id");
    if (!id) { id = uid(); sessionStorage.setItem("veyra-guest-profile-id", id); }
    return id;
  } catch { return "fallback"; }
}
const guestScope = `veyra-guest:${guestProfileId()}:`;
const memoryStore = new Map();
const ephemeral = key => INCOGNITO && EPHEMERAL_KEYS.has(key);
let storageScope = "guest";
try {
  const rawAuth = localStorage.getItem("veyra-auth");
  storageScope = rawAuth && safeJsonParse(rawAuth, null)?.user ? "account" : "guest";
} catch {}
function storageKey(key) { return storageScope === "guest" && GUEST_KEYS.has(key) ? guestScope + key : key; }
export function load(key, fallback) {
  if (ephemeral(key)) return memoryStore.has(key) ? safeJsonParse(memoryStore.get(key), fallback) : fallback;
  try { const raw = localStorage.getItem(storageKey(key)); return raw == null ? fallback : safeJsonParse(raw, fallback); } catch { return fallback; }
}
export function save(key, value) { if (ephemeral(key)) { memoryStore.set(key, JSON.stringify(value)); return; } try { localStorage.setItem(storageKey(key), JSON.stringify(value)); } catch {} }
export function remove(key) { if (ephemeral(key)) { memoryStore.delete(key); return; } try { localStorage.removeItem(storageKey(key)); } catch {} }
export function esc(s) { return String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m])); }
export function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } }
export function pathOf(u) { try { const x = new URL(u); return (x.pathname || "/") + (x.search || "") + (x.hash || ""); } catch { return String(u || ""); } }
export function displayUrl(u) { return String(u || "").replace(/^https?:\/\//, "").replace(/\/$/, ""); }
export function uid() { try { return crypto.randomUUID(); } catch { return "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); } }
export function fmtBytes(n) { n = Number(n) || 0; if (n < 1024) return `${n} B`; if (n < 1048576) return `${(n / 1024).toFixed(1)} kB`; if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`; return `${(n / 1073741824).toFixed(2)} GB`; }
export function fmtMs(n) { n = Number(n) || 0; return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`; }
export function fmtClock(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }
export function timeAgo(t) { const d = (Date.now() - new Date(t).getTime()) / 1000; if (d < 60) return "just now"; if (d < 3600) return `${Math.floor(d / 60)} min ago`; if (d < 86400) return `${Math.floor(d / 3600)} h ago`; return new Date(t).toLocaleDateString(); }
const ICON_COLORS = ["#5b7fd6", "#c2566b", "#3f9a78", "#b0772f", "#8a5cc9", "#2f8fa8", "#c0603c", "#5f8f3a"];
export function letterIcon(url, label = "") {
  const h = hostOf(url) || label || "V"; let n = 0; for (const c of h) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const ch = (h.replace(/^(m|en|www|app)\./, "")[0] || "V").toUpperCase();
  return { letter: ch, color: ICON_COLORS[n % ICON_COLORS.length] };
}
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export const DEFAULT_SETTINGS = {
  ...APPEARANCE, splitRatio: 50, performanceMode: "balanced", streamQuality: "adaptive", youtubeInline: true,
  searchEngine: "veyra", customSearch: "", suggestions: true,
  startup: "newtab", startupUrl: "", homepage: "",
  blockTrackers: false, doNotTrack: true, clearHistoryOnSessionEnd: false, warnBeforeClose: false,
  sessionWarnings: true, autoRestartSession: false,
  downloadsOpenOnStart: true, downloadsMax: 200, historyMax: 1000,
  focusRings: false, linkUnderline: false,
  runtime: "auto", pageEngine: "relay", searchViaRelay: true, confirmCloseWithCrawl: false, autoStopPrevious: true, requestTimeoutMs: 30000, browserFallback: true,
  serverMode: "automatic", customServerUrl: "", customBrowserUrl: "", localServerUrl: "http://localhost:10000", localBrowserUrl: "", settingsVersion: 8,
  consoleVerbosity: "debug", devRefreshMs: 1500, crawlerGlobalConcurrency: 24, crawlerHostConcurrency: 6,
  devtoolsDock: "bottom", devtoolsSize: 0.42, preserveLog: false, captureBodies: true,
  extensionDeveloperMode: false, shortcuts: {}, adminToken: "", vpnAutoProfile: "", ntpTiles: null,
  challengeHandoff: true, directOnChallenge: true, directSites: [], searchSource: "web", incognitoShortcutHint: true,
  signinMode: "ask", signinLane: "relay",

  helpTrainAi: null, helpTrainAiAskedAt: 0,

  neuralCrawlerEnabled: true, neuralCrawlerPrewarm: true, neuralCrawlerQueryExpansion: true,
  neuralCrawlerParallelSearch: true, neuralCrawlerBlockTrackers: true, neuralCrawlerProgressiveRender: true,
  neuralCrawlerRetrainOnFeedback: true, neuralCrawlerModelPath: "",

  internetProfile: "auto", wifiSsid: "", wifiFreq: "auto",
  cellApn: "", cellCarrier: "", cellType: "4g",
  customProxy: "", customDns: "", customGateway: "",
  bridgeInterface: "", bridgeFrom: "phone", castQuality: "auto", castFps: 30
};
export const settings = { ...DEFAULT_SETTINGS, ...load("veyra-settings", {}) };
delete settings.wifiPass;
delete settings.clearOnSessionEnd;

export function migrateSettings(obj) {
  if (!obj || typeof obj !== "object") return obj;
  const version = Number(obj.settingsVersion) || 0;
  if (version < 2) {
    obj.browserFallback = true;
    obj.requestTimeoutMs = Math.max(Number(obj.requestTimeoutMs) || 0, 30000);
    obj.settingsVersion = 2;
  }
  if (Number(obj.settingsVersion) < 3) {
    const legacy = String(obj.runtime || "auto");
    if (legacy === "browser") obj.runtime = "browser";
    else if (legacy === "proxy") obj.runtime = "proxy";
    else obj.runtime = "auto";
    obj.settingsVersion = 3;
  }
  if (Number(obj.settingsVersion) < 4) {
    obj.requestTimeoutMs = Math.max(Number(obj.requestTimeoutMs) || 0, 30000);
    obj.settingsVersion = 4;
  }
  if (Number(obj.settingsVersion) < 5) {
    obj.neuralCrawlerEnabled = obj.neuralCrawlerEnabled !== false;
    obj.neuralCrawlerPrewarm = obj.neuralCrawlerPrewarm !== false;
    obj.neuralCrawlerQueryExpansion = obj.neuralCrawlerQueryExpansion !== false;
    obj.neuralCrawlerParallelSearch = obj.neuralCrawlerParallelSearch !== false;
    obj.neuralCrawlerBlockTrackers = obj.neuralCrawlerBlockTrackers !== false;
    obj.neuralCrawlerProgressiveRender = obj.neuralCrawlerProgressiveRender !== false;
    obj.neuralCrawlerRetrainOnFeedback = obj.neuralCrawlerRetrainOnFeedback !== false;
    obj.settingsVersion = 5;
  }
  if (Number(obj.settingsVersion) < 6) {

    if (obj.clearHistoryOnSessionEnd == null) obj.clearHistoryOnSessionEnd = false;
    delete obj.clearOnSessionEnd;
    delete obj.wifiPass;
    obj.settingsVersion = 6;
  }
  if (Number(obj.settingsVersion) < 8) {
    // The page engine is the one place a visitor says which engine loads
    // everything. Relay is the default because a relay that is connected is
    // the visitor's own connection: leaving it unset would keep handing pages
    // to Veyra's address after they had explicitly started a relay.
    if (!["relay", "relay-chromium", "relay-both", "proxy", "browser", "auto"].includes(obj.pageEngine)) obj.pageEngine = "relay";
    obj.settingsVersion = 8;
  }
  if (Number(obj.settingsVersion) < 7) {
    if (!["automatic", "custom", "local"].includes(obj.serverMode)) obj.serverMode = "automatic";
    if (obj.customServerUrl == null) obj.customServerUrl = "";
    if (obj.customBrowserUrl == null) obj.customBrowserUrl = "";
    if (obj.localServerUrl == null) obj.localServerUrl = "http://localhost:10000";
    if (obj.localBrowserUrl == null) obj.localBrowserUrl = "";
    obj.settingsVersion = 7;
  }
  return obj;
}
{ const stored = load("veyra-settings", null); if (stored && (Number(stored.settingsVersion) || 0) < 8) { Object.assign(settings, migrateSettings(stored)); delete settings.clearOnSessionEnd; delete settings.wifiPass; save("veyra-settings", settings); } }
{ const stored = load("veyra-settings", null); if (stored && ("wifiPass" in stored || "clearOnSessionEnd" in stored)) save("veyra-settings", settings); }
export function saveSettings({ refresh = true } = {}) { save("veyra-settings", settings); if (refresh) hooks.onSettingsChanged?.(); hooks.scheduleSync?.(); }
export function resetSettings() { for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, DEFAULT_SETTINGS); saveSettings(); }

export const SEARCH_ENGINES = {
  veyra: { name: "Veyra Search", url: "" },
  // Search runs through the Veyra Relay on this computer, so the engines see
  // the visitor's own connection instead of Veyra's address. It is a lane, not
  // a provider: the server still chooses the results, just fetches them here.
  relay: { name: "Veyra Relay (my computer)", url: "", relay: true },
  duckduckgo: { name: "DuckDuckGo", url: "https://html.duckduckgo.com/html/?q=%s" },
  bing: { name: "Bing", url: "https://www.bing.com/search?q=%s" },
  brave: { name: "Brave Search", url: "https://search.brave.com/search?q=%s" },

  google: { name: "Google", url: "https://www.google.com/search?q=%s", engine: "browser" },
  wikipedia: { name: "Wikipedia", url: "https://en.wikipedia.org/w/index.php?search=%s" },
  custom: { name: "Custom", url: "" }
};
export function engineName() { return settings.searchEngine === "custom" ? (hostOf(settings.customSearch.replace("%s", "q")) || "Custom") : (SEARCH_ENGINES[settings.searchEngine]?.name || "Veyra Search"); }
export function engineUrl(q) {
  if (settings.searchEngine === "custom" && /%s/.test(settings.customSearch)) return settings.customSearch.replace("%s", encodeURIComponent(q));
  const e = SEARCH_ENGINES[settings.searchEngine]; return e?.url ? e.url.replace("%s", encodeURIComponent(q)) : "";
}

const readSessionAuth = () => load("veyra-auth", null);
export const auth = { token: readSessionAuth()?.token || "", user: readSessionAuth()?.user || null, admin: false, config: null };
storageScope = auth.user ? "account" : "guest";
export function setAuth(token, user) {
  auth.token = token || ""; auth.user = user || null;
  storageScope = auth.user ? "account" : "guest";
  if (token) save("veyra-auth", { token, user });
  else remove("veyra-auth");
  hooks.onAuthChanged?.();
}
export function isAdmin() { return !!(auth.admin || auth.user?.role === "admin"); }

export class ApiError extends Error { constructor(message, status = 0, code = "API_ERROR", requestId = "", body = null) { super(message); this.status = status; this.code = code; this.requestId = requestId; this.body = body; } }
export const netLog = [];

let apiLastSuccessAt = 0;
let failoverInFlight = null;
async function failoverToBackup(api) {
  if (failoverInFlight) return failoverInFlight;
  failoverInFlight = (async () => {
    if (!canAttemptFailover()) return false;
    const alternative = await findAlternativeApi(api);
    if (!alternative) return false;
    try { toast("Veyra's active server is unavailable. Switching to a backup…", { kind: "err" }); } catch {}
    // A reload is intentional: iframes, postMessage origins and websocket
    // targets all need to be rebuilt against the new API origin. Continuing
    // with a half-switched tab would leak stale origin checks.
    setTimeout(() => { try { location.reload(); } catch {} }, 250);
    return true;
  })().finally(() => { setTimeout(() => { failoverInFlight = null; }, 1000); });
  return failoverInFlight;
}
export async function api(path, options = {}) {
  const method = String(options.method || (options.json !== undefined ? "POST" : "GET")).toUpperCase();
  const requestId = uid();
  const controller = new AbortController();
  const timeoutMs = Math.max(1000, Number(options.timeoutMs || settings.requestTimeoutMs || 30000));
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const externalSignal = options.signal;
  let detachExternal = null;
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else {
      const abortFromCaller = () => controller.abort();
      externalSignal.addEventListener("abort", abortFromCaller, { once: true });
      detachExternal = () => externalSignal.removeEventListener("abort", abortFromCaller);
    }
  }
  const start = performance.now();
  const headers = new Headers(options.headers || {});
  const requestToken = auth.token;
  const apiBase = options.apiBase || (path.startsWith("/api/browser/") ? BROWSER_API : API);
  const isolatedBrowserLane = apiBase === BROWSER_API && BROWSER_API !== API;
  const querySid = /^\/api\/(?:vpn|cast|browser)\//.test(String(path))
    ? new URLSearchParams(String(path).split("?")[1] || "").get("sid") || new URLSearchParams(String(path).split("?")[1] || "").get("sessionId") || ""
    : "";
  const sessionId = (String(path).match(/^\/api\/session\/([A-Za-z0-9_-]{16,80})(?:[/?#]|$)/) || [])[1] ||
    options.proxySessionId || options.json?.sessionId || options.json?.sid || querySid || "";
  const sessionSecret = options.sessionSecret || sessionSecretFor(sessionId);
  if (sessionSecret) headers.set("x-veyra-session-secret", String(sessionSecret));
  headers.set("X-Veyra-Request-ID", requestId);
  // A browser-session route needs both the browser id (in the path) and the
  // proxy session that owns that tab. The server refuses a request that only
  // holds the browser id.
  if (options.proxySessionId) headers.set("x-veyra-proxy-session", String(options.proxySessionId));
  if (requestToken && !isolatedBrowserLane) headers.set("Authorization", `Bearer ${requestToken}`);
  if (settings.adminToken && !isolatedBrowserLane) headers.set("X-Veyra-Admin-Token", settings.adminToken);
  let body = options.body;
  if (options.json !== undefined) { headers.set("content-type", "application/json"); body = JSON.stringify(options.json); }
  try {
    const privateTraffic = INCOGNITO || !auth.user || hooks.isEphemeralSession?.();
    // Session routes move to the versioned contract when the secret is known.
    // Other API calls stay on the legacy path, which also accepts the secret.
    const upgraded = sessionSecret && apiBase === API
      ? String(path).replace(/^\/api\/session\//, "/api/v2/session/")
      : String(path);
    const requestPath = privateTraffic && upgraded.startsWith("/api/search")
      ? `${upgraded}${upgraded.includes("?") ? "&" : "?"}private=1` : upgraded;
    const response = await rawFetch(apiBase + requestPath, { method, headers, body, signal: controller.signal, credentials: "omit", ...(options.keepalive ? { keepalive: true } : {}), ...(privateTraffic ? { cache: "no-store" } : {}) });
    apiLastSuccessAt = Date.now();
    const rid = response.headers.get("X-Veyra-Request-ID") || requestId;
    const text = await response.text();
    const ct = response.headers.get("content-type") || "";
    const data = text ? (/json/i.test(ct) ? safeJsonParse(text, null) : text) : null;
    if (data && typeof data === "object" && data.sessionId && data.sessionSecret) rememberSessionSecret(data.sessionId, data.sessionSecret);
    if (!privateTraffic) { netLog.push({ time: Date.now(), method, path, status: response.status, ms: Math.round(performance.now() - start), requestId: rid }); if (netLog.length > 500) netLog.shift(); }
    if (!response.ok) {
      const err = new ApiError(data?.error || (typeof data === "string" ? data.slice(0, 300) : `HTTP ${response.status}`), response.status, data?.code || "HTTP_ERROR", rid, data);
      if (err.code === "SESSION_EXPIRED") hooks.onSessionExpired?.("server");
      if (response.status === 401 && requestToken && auth.token === requestToken && /^\/api\/auth\/(me|data)/.test(path)) setAuth("", null);
      // A proxy/load-balancer HTML error (for example Render's suspended
      // page) is not a Veyra application error. JSON 503s are application
      // decisions and must be returned to the caller unchanged.
      if ([502, 503, 504].includes(response.status) && (typeof data === "string" || data == null) && !options.noFailover) {
        void failoverToBackup(API);
      }
      throw err;
    }
    return data;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (!INCOGNITO && auth.user && !hooks.isEphemeralSession?.()) netLog.push({ time: Date.now(), method, path, status: "ERR", ms: Math.round(performance.now() - start), requestId });
    const callerCancelled = externalSignal?.aborted && !timedOut;
    if (!callerCancelled && !options.noFailover) void failoverToBackup(API);
    throw new ApiError(
      e?.name === "AbortError" && timedOut ? `Request timed out after ${Math.round(timeoutMs / 1000)} s.` : (callerCancelled ? "Request cancelled." : (e?.message || String(e))),
      0,
      e?.name === "AbortError" && timedOut ? "API_TIMEOUT" : callerCancelled ? "API_CANCELLED" : "API_NETWORK_ERROR",
      requestId
    );
  } finally { clearTimeout(timer); detachExternal?.(); }
}
export function proxyUrl(url, mode = "view", sid = "", from = "", apiBase = API, opts = {}) {
  const base = apiBase + (mode === "resource" ? "/api/resource?url=" : mode === "download" ? "/api/download?url=" : "/api/view?url=") + encodeURIComponent(url);
  const params = [];
  if (sid) params.push(`sid=${encodeURIComponent(sid)}`);

  if (mode === "view" && from && /^https?:\/\//i.test(from)) params.push(`from=${encodeURIComponent(from)}`);
  // render=1 asks the server to build this document in the visitor's own
  // browser through their relay instead of fetching it as bytes. Only a
  // document can be rendered, so the flag never travels on assets.
  if (mode === "view" && opts.render) params.push("render=1");
  return params.length ? `${base}&${params.join("&")}` : base;
}

let apiAwakePromise = null;
let apiAwakeAt = 0;
export function ensureApiAwake(onStatus = null) {

  if (Date.now() - apiLastSuccessAt < 120000) return Promise.resolve(true);
  if (apiAwakePromise && Date.now() - apiAwakeAt < 180000) return apiAwakePromise;
  const probe = (async () => {
    const started = Date.now();
    while (Date.now() - started < 75000) {
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 4000);
        const t0 = performance.now();
        try { await rawFetch(`${API}/api/health`, { cache: "no-store", signal: ctl.signal }); } finally { clearTimeout(timer); }
        if (performance.now() - t0 < 2500) return true;
      } catch {}
      onStatus?.("Veyra's server is waking up — the first page can take a minute…");
      await new Promise(r => setTimeout(r, 3000));
    }
    return false;
  })();
  apiAwakePromise = probe.then(ok => { apiAwakeAt = Date.now(); return ok; });
  return apiAwakePromise;
}

export async function sendNeuralFeedback(url, positive, weight = 1.0) {
  if (INCOGNITO || !auth.user || hooks.isEphemeralSession?.() || !settings.neuralCrawlerEnabled || !settings.neuralCrawlerRetrainOnFeedback) return;
  try { await api("/api/neural/feedback", { json: { url, positive, weight }, timeoutMs: 5000 }); } catch {}
}
export async function getNeuralStats() {
  try { return await api("/api/neural/stats", { timeoutMs: 5000 }); } catch { return null; }
}

export const logs = [];
// Support/diagnostics hook: lets a console or test harness read the in-app log.
try { globalThis.__VEYRA_LOGS = logs; } catch { /* non-browser context */ }
export function addLog(level, message, meta = {}) {
  logs.push({ time: Date.now(), level, message: String(message), meta }); if (logs.length > 3000) logs.splice(0, logs.length - 3000);
  hooks.onLog?.();
}

export function promptDialog({ title, description = "", fields = [], ok = "Save" }) {
  const dlg = $("promptDialog"); $("promptTitle").textContent = title; $("promptOk").textContent = ok;
  const titleEl = $("promptTitle");
  let descEl = $("promptDescription");
  if (!descEl) { descEl = document.createElement("p"); descEl.id = "promptDescription"; descEl.className = "muted"; titleEl.insertAdjacentElement("afterend", descEl); }
  descEl.textContent = String(description || ""); descEl.classList.toggle("hidden", !description);
  $("promptFields").innerHTML = fields.map(f => f.type === "textarea"
    ? `<label class="field"><span>${esc(f.label)}</span><textarea name="${esc(f.name)}" rows="6" placeholder="${esc(f.placeholder || "")}">${esc(f.value || "")}</textarea></label>`
    : `<label class="field"><span>${esc(f.label)}</span><input name="${esc(f.name)}" type="${esc(f.type || "text")}" value="${esc(f.value || "")}" placeholder="${esc(f.placeholder || "")}" ${f.required ? "required" : ""}></label>`).join("");
  return new Promise(resolve => {
    const done = () => { dlg.removeEventListener("close", done); if (dlg.returnValue !== "ok") return resolve(null); const out = {}; for (const f of fields) out[f.name] = dlg.querySelector(`[name="${f.name}"]`).value; resolve(out); };
    dlg.addEventListener("close", done); dlg.returnValue = ""; dlg.showModal(); setTimeout(() => dlg.querySelector("input,textarea")?.focus(), 30);
  });
}
export function confirmDialog(title, text, ok = "Confirm") {
  return promptDialog({ title, description: text, fields: [], ok }).then(r => !!r).finally(() => {});
}
export async function copyText(text) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(String(text));
    toast("Copied to clipboard");
    return true;
  } catch {
    toast("Copy failed", { kind: "err" });
    return false;
  }
}

let openLayer = null;
export function openFloating(el, anchor, { align = "right", offset = 6 } = {}) {
  closeFloating(); el.classList.remove("hidden"); openLayer = el;
  const r = anchor.getBoundingClientRect(); const w = el.offsetWidth, h = el.offsetHeight;
  let left = align === "right" ? r.right - w : r.left; left = Math.max(8, Math.min(innerWidth - w - 8, left));
  let top = r.bottom + offset; if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - offset);
  el.style.left = left + "px"; el.style.top = top + "px";
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
}
function outside(e) { if (openLayer && !openLayer.contains(e.target) && !e.target.closest?.("[data-floating-anchor]")) closeFloating(); }
export function closeFloating() { if (openLayer) openLayer.classList.add("hidden"); openLayer = null; document.removeEventListener("pointerdown", outside, true); }
export function floatingOpen(el) { return openLayer === el; }
export function ctxMenu(x, y, items) {
  const m = $("ctxMenu"); m.innerHTML = items.map((it, i) => it === "-" ? `<div class="menu-sep"></div>` : `<button class="menu-item" data-i="${i}" ${it.disabled ? "disabled" : ""}><span class="lbl">${esc(it.label)}</span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ""}</button>`).join("");
  closeFloating(); m.classList.remove("hidden"); openLayer = m;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + "px";
  m.querySelectorAll("[data-i]").forEach(b => b.onclick = () => { closeFloating(); items[Number(b.dataset.i)].action?.(); });
  setTimeout(() => document.addEventListener("pointerdown", outside, true), 0);
}
