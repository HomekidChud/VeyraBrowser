import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { choose, candidates, sanitize, probe } from "../launcher-extension/lib/servers.js";
import { directSiteUrl, settingsUrl, veyraLink } from "../launcher-extension/lib/urls.js";

const dir = new URL("../launcher-extension/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8"));

test("manifest is a complete MV3 extension", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  for (const size of ["16", "32", "48", "128"]) assert.ok(existsSync(new URL(manifest.icons[size], dir)), `icon ${size}`);
  for (const f of [manifest.background.service_worker, manifest.action.default_popup, manifest.options_ui.page]) assert.ok(existsSync(new URL(f, dir)), f);
  assert.equal(manifest.omnibox.keyword, "veyra");
  assert.ok(manifest.permissions.includes("storage") && manifest.permissions.includes("contextMenus"));
  assert.ok(!manifest.permissions.includes("tabs") && !manifest.permissions.includes("cookies"), "no broad permissions");
  assert.match(manifest.content_security_policy.extension_pages, /script-src 'self'/);
  const msgs = JSON.parse(readFileSync(new URL("_locales/en/messages.json", dir), "utf8"));
  const text = readFileSync(new URL("manifest.json", dir), "utf8");
  for (const [, key] of text.matchAll(/__MSG_(\w+)__/g)) assert.ok(msgs[key], `missing message ${key}`);
});

test("URL helpers", () => {
  assert.equal(directSiteUrl("http://x.com"), "");
  assert.equal(directSiteUrl("https://u:p@x.com"), "");
  assert.equal(directSiteUrl(" https://x.com/a "), "https://x.com/a");
  assert.equal(new URL(veyraLink("example.com")).searchParams.get("url"), "https://example.com/");
  assert.equal(new URL(veyraLink("best pizza")).searchParams.get("q"), "best pizza");
});

test("relay shortcut opens the app's own Settings route", () => {
  // The relay is permanent per account, so its command is copied and revoked in
  // Settings. The launcher only needs to land on the same URL the app uses.
  // Deep links live at the site root; nesting them under /browse/ lands on the
  // host's 404 fallback and opens a new tab instead of Settings.
  assert.equal(settingsUrl(), "https://homekidchud.github.io/VeyraBrowser/web/settings");
  assert.equal(settingsUrl("https://veyra.example/app/browse/"), "https://veyra.example/app/settings");
  assert.equal(settingsUrl("https://veyra.example/app/"), "https://veyra.example/app/settings");
  assert.equal(settingsUrl("http://insecure.example/"), "https://homekidchud.github.io/VeyraBrowser/web/settings", "only https frontends are followed");
  assert.equal(settingsUrl("https://user:pw@veyra.example/app/"), "https://homekidchud.github.io/VeyraBrowser/web/settings", "credentials are refused");
  const popup = readFileSync(new URL("popup.html", dir), "utf8");
  assert.match(popup, /id="open-relay"/, "the popup offers the relay shortcut");
  const popupJs = readFileSync(new URL("popup.js", dir), "utf8");
  assert.match(popupJs, /settingsUrl/, "the shortcut uses the Settings URL helper");
  assert.ok(!/session limit|session has ended/i.test(popup + popupJs), "no copy still calls the relay session-bound");
});

test("server pool: priority failover, local mode, rotation, disabled servers", async () => {
  const boot = { apiBase: "https://a.example", apiFallbacks: ["https://b.example"] };
  const s = sanitize({ mode: "auto", servers: [{ url: "https://c.example", priority: 5 }, { url: "https://d.example", enabled: false }, { url: "http://evil.example" }] });
  assert.deepEqual(candidates(s, boot), ["https://a.example", "https://b.example", "https://c.example"]);
  const fetchImpl = down => async url => {
    const host = new URL(url).hostname;
    if (down.includes(host)) throw new Error("down");
    return new Response(JSON.stringify({ ok: true, api: "veyra" }), { headers: { "content-type": "application/json" } });
  };
  assert.equal((await choose(s, boot, { fetchImpl: fetchImpl(["a.example"]) })).active, "https://b.example");
  assert.equal((await choose(s, boot, { fetchImpl: fetchImpl(["a.example", "b.example", "c.example"]) })).active, "");
  const local = sanitize({ mode: "local", localUrl: "http://localhost:4000" });
  assert.equal(candidates(local, boot)[0], "http://localhost:4000");
  assert.equal(sanitize({ mode: "local", localUrl: "http://evil.example" }).localUrl, "http://localhost:10000");
  const rr = sanitize({ strategy: "round-robin", servers: [{ url: "https://c.example" }] });
  const picks = new Set();
  for (let i = 0; i < 40; i++) picks.add((await choose(rr, boot, { fetchImpl: fetchImpl([]) })).active);
  assert.ok(picks.size > 1);
  assert.equal((await probe("https://a.example", { fetchImpl: async () => new Response("<html>", { status: 503 }) })).ok, false);
});
