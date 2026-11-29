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
  assert.deepEqual(seen.sort(), ["https://backup.example/health", "https://primary.example/health"]);
  assert.equal(store.getItem(API_ENDPOINT_STORAGE_KEY), "https://backup.example");
  assert.equal(globalThis.__VEYRA_API__, "https://backup.example");
});

test("boot config defines the only fallback origins", async () => {
  const config = await loadFailoverConfig({
    doc: doc({ "veyra-api": "https://primary.example" }),
    locationLike: locationLike(),
    storage: storage(),
    fetchImpl: async url => {
      assert.equal(url, "https://pages.example/VeyraBrowser/web/config/boot.json");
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
