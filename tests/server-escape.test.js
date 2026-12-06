import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

// Runs the real bootstrap shell in a stub DOM to prove that `?server=hosted`
// and `?server=reset` change what the next boot uses. This is the escape from
// a saved server that never answers, so it has to work before any probe, any
// import and any gate check.

const source = fs.readFileSync(new URL("../web/src/bootstrap.js", import.meta.url), "utf8");

function boot({ search = "", settings = {}, pool = null } = {}) {
  const store = new Map();
  store.set("veyra-settings", JSON.stringify(settings));
  if (pool) store.set("veyra-server-pool", JSON.stringify(pool));
  store.set("veyra-api-endpoint", "http://localhost:10000");
  const navigations = [];
  const context = {
    window: {},
    document: {
      title: "",
      documentElement: { dataset: {}, style: { setProperty() {} } },
      head: { appendChild() {} },
      body: { appendChild() {}, className: "" },
      getElementById: () => null,
      createElement: () => ({ dataset: {}, style: {}, appendChild() {} })
    },
    localStorage: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key)
    },
    sessionStorage: { getItem: () => null, setItem() {} },
    location: { pathname: "/web/index.html", search, hash: "", hostname: "127.0.0.1", protocol: "http:", replace: url => navigations.push(url) },
    history: { replaceState: (_state, _title, url) => navigations.push(url) },
    navigator: {},
    matchMedia: () => ({ matches: false }),
    setTimeout: () => 0,
    clearTimeout: () => {},
    URLSearchParams, URL, JSON, console
  };
  // The shell ends by importing the endpoint module, which a stub context
  // cannot resolve. Every check below happens earlier, on purpose.
  try { vm.runInNewContext(source, context); } catch {}
  return { store, navigations, settings: () => JSON.parse(store.get("veyra-settings") || "{}") };
}

// 1. Stuck on local: ?server=hosted returns to hosted Veyra.
{
  const before = { serverMode: "local", localServerUrl: "http://localhost:10000", theme: "light" };
  const run = boot({ search: "?server=hosted", settings: before });
  const after = run.settings();
  assert.equal(after.serverMode, "automatic", "hosted clears the saved local mode");
  assert.equal(after.theme, "light", "other settings are untouched");
  assert.equal(after.localServerUrl, "http://localhost:10000", "the local URL is kept for later");
  assert.equal(run.store.has("veyra-api-endpoint"), false, "the pinned endpoint is forgotten");
  assert.match(String(run.navigations.at(-1)), /^\/web\/index\.html$/, "the server parameter is removed from the address");
}

// 2. The same escape leaves a pinned local pool alone.
{
  const run = boot({ search: "?server=hosted", settings: { serverMode: "local" }, pool: { mode: "local", localUrl: "http://localhost:10000", servers: [] } });
  const pool = JSON.parse(run.store.get("veyra-server-pool"));
  assert.equal(pool.mode, "auto", "a pinned local pool is released");
  assert.equal(pool.localUrl, "http://localhost:10000", "the local address is still remembered");
}

// 3. ?server=reset also forgets the saved URLs.
{
  const run = boot({ search: "?server=reset", settings: { serverMode: "custom", customServerUrl: "https://old.example" } });
  const after = run.settings();
  assert.equal(after.serverMode, "automatic");
  assert.equal(after.customServerUrl, undefined, "reset forgets a server that may be wrong");
}

// 4. Without the parameter nothing changes: a normal reload must not drop a
//    deliberately chosen server.
{
  const run = boot({ settings: { serverMode: "custom", customServerUrl: "https://mine.example" } });
  assert.equal(run.settings().serverMode, "custom", "a normal boot keeps the chosen server");
  assert.equal(run.store.get("veyra-api-endpoint"), "http://localhost:10000", "a normal boot keeps the pinned endpoint");
  assert.equal(run.navigations.length, 0, "a normal boot rewrites no URL");
}

console.log("Server escape checks passed");
