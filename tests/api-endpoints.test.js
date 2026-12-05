import test from "node:test";
import assert from "node:assert/strict";
import {
  API_ENDPOINT_STORAGE_KEY,
  API_FAILOVER_AT_KEY,
  canAttemptFailover,
  findAlternativeApi,
  getActiveApi,
  loadFailoverConfig,
  normalizeApiUrl,
  readUserServerConfig,
  probeApiEndpoint,
  selectApiEndpoint
} from "../web/src/api-endpoints.js";

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    values
  };
}

function doc(meta = {}) {
  return {
    baseURI: "https://pages.example/VeyraBrowser/web/",
    querySelector(selector) {
      const name = /meta\[name="([^"]+)"\]/.exec(selector)?.[1];
      return name && meta[name] ? { content: meta[name] } : null;
    }
  };
}

function locationLike(overrides = {}) {
  return { hostname: "pages.example", search: "", ...overrides };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

test("only HTTPS origins and loopback HTTP origins are accepted", () => {
  assert.equal(normalizeApiUrl("https://veyra.example/"), "https://veyra.example");
  assert.equal(normalizeApiUrl("http://127.0.0.1:10000/"), "http://127.0.0.1:10000");
  assert.equal(normalizeApiUrl("http://veyra.example"), "");
  assert.equal(normalizeApiUrl("https://user:pass@veyra.example"), "");
  assert.equal(normalizeApiUrl("https://veyra.example/?x=1"), "");
  assert.equal(normalizeApiUrl("javascript:alert(1)"), "");
});

test("normal users can select a custom Render server or local server before boot", () => {
  const custom = storage({ "veyra-settings": JSON.stringify({ serverMode: "custom", customServerUrl: "https://my-veyra.onrender.com/", customBrowserUrl: "https://my-browser.onrender.com/" }) });
  assert.deepEqual(readUserServerConfig(custom), { mode: "custom", api: "https://my-veyra.onrender.com", browser: "https://my-browser.onrender.com" });
  const local = storage({ "veyra-settings": JSON.stringify({ serverMode: "local", localServerUrl: "http://localhost:4000" }) });
  assert.deepEqual(readUserServerConfig(local), { mode: "local", api: "http://localhost:4000", browser: "http://localhost:4000" });
  const invalid = storage({ "veyra-settings": JSON.stringify({ serverMode: "custom", customServerUrl: "http://evil.example" }) });
  assert.equal(readUserServerConfig(invalid).mode, "automatic");
});

test("health probes reject HTML, 503 and non-Veyra JSON", async () => {
  assert.equal(await probeApiEndpoint("https://veyra.example", {
    fetchImpl: async () => new Response("<h1>Service Suspended</h1>", { status: 503, headers: { "content-type": "text/html" } })
  }), false);
  assert.equal(await probeApiEndpoint("https://veyra.example", {
    fetchImpl: async () => jsonResponse({ ok: false })
  }), false);
  assert.equal(await probeApiEndpoint("https://veyra.example", {
    fetchImpl: async () => jsonResponse({ ok: true, api: "other" })
  }), false);
  assert.equal(await probeApiEndpoint("https://veyra.example", {
    fetchImpl: async () => jsonResponse({ ok: true, api: "veyra" })
  }), true);
});

test("selection uses the first healthy configured backend and does not trust arbitrary storage", async () => {
  const store = storage({
    [API_ENDPOINT_STORAGE_KEY]: "https://attacker.example"
  });
  const config = {
    primary: "https://primary.example",
    fallbacks: ["https://backup.example"],
    enabled: true,
    timeoutMs: 100,
    cooldownMs: 1000
  };
  const seen = [];
  const chosen = await selectApiEndpoint({
    doc: doc(), locationLike: locationLike(), storage: store, config,
    fetchImpl: async url => {
      seen.push(url);
      if (url.startsWith("https://primary.example")) return new Response("<h1>suspended</h1>", { status: 503, headers: { "content-type": "text/html" } });
      return jsonResponse({ ok: true, api: "veyra" });
    }
  });
  assert.equal(chosen, "https://backup.example");
  assert.deepEqual(seen.filter(u => u.endsWith("/health")).sort(), ["https://backup.example/health", "https://primary.example/health"]);
  assert.equal(store.getItem(API_ENDPOINT_STORAGE_KEY), "https://backup.example");
  assert.equal(globalThis.__VEYRA_API__, "https://backup.example");
});

test("boot config defines the only fallback origins", async () => {
  const config = await loadFailoverConfig({
    doc: doc({ "veyra-api": "https://primary.example" }),
    locationLike: locationLike(),
    storage: storage(),
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://pages.example/VeyraBrowser/web/config/boot.json");
      assert.equal(options.cache, "default", "static boot configuration should use the host's freshness policy");
      return jsonResponse({ apiBase: "https://primary.example", apiFallbacks: ["https://backup.example"], apiFailover: { probeTimeoutMs: 900 } });
    }
  });
  assert.equal(config.primary, "https://primary.example");
  assert.deepEqual(config.fallbacks, ["https://backup.example"]);
  assert.equal(config.timeoutMs, 900);
});

test("alternative selection excludes the failed origin", async () => {
  const config = {
    primary: "https://primary.example",
    fallbacks: ["https://backup.example", "https://second.example"],
    enabled: true,
    timeoutMs: 100
  };
  const alt = await findAlternativeApi("https://primary.example", {
    doc: doc(), locationLike: locationLike(), storage: storage(), config,
    fetchImpl: async url => {
      if (url.startsWith("https://backup.example")) throw new Error("offline");
      return jsonResponse({ ok: true, api: "veyra" });
    }
  });
  assert.equal(alt, "https://second.example");
});

test("failover cooldown prevents reload loops and active API reads selected storage", () => {
  const store = storage();
  assert.equal(canAttemptFailover({ storage: store, now: 5000, cooldownMs: 30000 }), true);
  assert.equal(canAttemptFailover({ storage: store, now: 10000, cooldownMs: 30000 }), false);
  assert.equal(store.getItem(API_FAILOVER_AT_KEY), "5000");
  store.setItem(API_ENDPOINT_STORAGE_KEY, "https://backup.example");
  delete globalThis.__VEYRA_API__;
  assert.equal(getActiveApi({ storage: store }), "https://backup.example");
});

test("a single suspended primary is reported as not ready for a clean maintenance screen", async () => {
  delete globalThis.__VEYRA_API_READY__;
  const chosen = await selectApiEndpoint({
    doc: doc(), locationLike: locationLike(), storage: storage(),
    config: { primary: "https://primary.example", fallbacks: [], enabled: true, timeoutMs: 100, cooldownMs: 1000 },
    fetchImpl: async () => new Response("<h1>Service Suspended</h1>", { status: 503, headers: { "content-type": "text/html" } })
  });
  assert.equal(chosen, "https://primary.example");
  assert.equal(globalThis.__VEYRA_API_READY__, false);
});

test("device pool: pinned server goes first, local mode uses loopback, rotation spreads over healthy servers", async () => {
  const { savePool } = await import("../web/src/server-pool.js");
  const store = storage();
  savePool({ mode: "pinned", pinned: "b", servers: [
    { id: "a", name: "A", url: "https://a.example", priority: 10 },
    { id: "b", name: "B", url: "https://b.example", priority: 20 },
    { id: "c", name: "C", url: "https://c.example", enabled: false }
  ] }, store);
  const boot = { ok: true, json: async () => ({ apiBase: "https://boot.example" }), headers: new Headers({ "content-type": "application/json" }) };
  const cfg = await loadFailoverConfig({ doc: doc(), locationLike: locationLike(), storage: store, fetchImpl: async () => boot });
  assert.equal(cfg.primary, "https://b.example");
  assert.deepEqual(cfg.fallbacks, ["https://boot.example", "https://a.example"], "disabled servers are skipped");

  savePool({ mode: "local", localUrl: "http://localhost:4000", servers: [] }, store);
  const local = await loadFailoverConfig({ doc: doc(), locationLike: locationLike(), storage: store, fetchImpl: async () => boot });
  assert.equal(local.primary, "http://localhost:4000");
  assert.equal(local.fallbacks[0], "https://boot.example");

  savePool({ mode: "local", localUrl: "http://evil.example", servers: [] }, store);
  assert.equal((await loadFailoverConfig({ doc: doc(), locationLike: locationLike(), storage: store, fetchImpl: async () => boot })).primary, "http://localhost:10000");

  savePool({ mode: "auto", strategy: "round-robin", servers: [{ url: "https://a.example" }, { url: "https://b.example" }] }, store);
  const rr = await loadFailoverConfig({ doc: doc(), locationLike: locationLike(), storage: store, fetchImpl: async () => boot });
  assert.equal(rr.rotate, true);
  const chosen = new Set();
  for (let i = 0; i < 40; i++) chosen.add(await selectApiEndpoint({ doc: doc(), locationLike: locationLike(), storage: storage(), config: rr, fetchImpl: async () => jsonResponse({ ok: true, api: "veyra", ok2: 1 }) }));
  assert.ok(chosen.size > 1, "rotation uses more than one healthy server");
});

test("published server list is cached from a healthy origin and used as extra fallbacks", async () => {
  const { refreshPublishedServers, loadPublished } = await import("../web/src/server-pool.js");
  const store = storage();
  await refreshPublishedServers("https://boot.example", { storage: store, fetchImpl: async () => jsonResponse({ ok: true, strategy: "priority", servers: [{ id: "x", name: "X", url: "https://x.example" }, { url: "javascript:alert(1)" }] }) });
  assert.deepEqual(loadPublished(store).servers.map(s => s.url), ["https://x.example"]);
});
