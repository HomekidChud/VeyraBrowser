import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { readExtensionFolder, parseChromeManifest, buildExtensionShim, buildBackgroundWorkerSource } from "../web/src/extension-manifest.js";
import { bundleModules, buildExtensionPage, parseServerList, resolvePath } from "../web/src/extension-bundle.js";
import { actionAvailability } from "../web/src/extension-actions.js";

const root = new URL("../launcher-extension/", import.meta.url);
function walk(dirUrl, prefix = "") {
  const out = [];
  for (const e of readdirSync(dirUrl, { withFileTypes: true })) {
    const url = new URL(e.name + (e.isDirectory() ? "/" : ""), dirUrl);
    if (e.isDirectory()) out.push(...walk(url, `${prefix}${e.name}/`));
    else if (/\.png$/.test(e.name)) out.push({ path: prefix + e.name, dataUrl: `data:image/png;base64,${readFileSync(url).toString("base64")}` });
    else out.push({ path: prefix + e.name, text: readFileSync(url, "utf8") });
  }
  return out;
}

test("bundler resolves relative imports, default and namespace imports, re-exports", () => {
  const files = {
    "sw.js": 'import def, { a as b } from "./lib/x.js";\nimport * as ns from "./lib/y.js";\nexport const top = def + b + ns.y;\nglobalThis.out = top;',
    "lib/x.js": 'export default 1;\nexport const a = 2;',
    "lib/y.js": 'export { z as y } from "./z.js";',
    "lib/z.js": 'export function z() {}\nexport const z2 = 3;'
  };
  files["lib/z.js"] = "export const z = 4;";
  const code = bundleModules(files, "sw.js");
  new Function(code)();
  assert.equal(globalThis.out, 7);
  assert.throws(() => bundleModules({ "a.js": 'import "lodash";' }, "a.js"), /cannot import "lodash"/);
  assert.throws(() => bundleModules({ "a.js": 'import "./b.js";' }, "a.js"), /missing/);
  assert.equal(resolvePath("lib/a.js", "../b/c.js"), "b/c.js");
});

test("extension pages become html, css and scripts", () => {
  const page = buildExtensionPage({
    "pop/p.html": '<!doctype html><link rel="stylesheet" href="p.css"><body><img src="../i.png"><script src="p.js"></script><script>alert(1)</script></body>',
    "pop/p.css": "body{color:red}", "pop/p.js": "window.ran = 1;", "i.png": "data:image/png;base64,YQ=="
  }, "pop/p.html");
  assert.equal(page.css, "body{color:red}");
  assert.deepEqual(page.scripts, ["window.ran = 1;"]);
  assert.ok(!/<script|stylesheet/.test(page.html));
  assert.equal(page.assets["i.png"], "data:image/png;base64,YQ==");
  assert.ok(page.warnings.some(w => w.includes("inline")));
});

test("veyra-servers.json is validated", () => {
  const list = parseServerList(JSON.stringify({ servers: [
    { name: "A", url: "https://a.example.com/", kind: "fly" },
    { url: "http://evil.example.com" }, { url: "https://u:p@x.example.com" }, "https://b.example.com",
    { url: "http://localhost:10000", kind: "local" }
  ] }));
  assert.deepEqual(list.map(s => s.url), ["https://a.example.com", "https://b.example.com", "http://localhost:10000"]);
  assert.equal(list[0].kind, "fly");
  assert.deepEqual(parseServerList("not json"), []);
});

test("the launcher extension installs completely from an unpacked folder", () => {
  const { manifest, files } = readExtensionFolder(walk(root));
  const rec = parseChromeManifest(manifest, files);
  assert.equal(rec.name, "Veyra Browser");
  for (const s of ["16", "32", "48", "128"]) assert.match(rec.iconData[s], /^data:image\/png;base64,/, `icon ${s}`);
  assert.match(rec.action.iconData[16] || rec.iconData[16], /^data:image\/png/);
  assert.ok(rec.pages.popup.scripts.length === 1 && rec.pages.popup.html.includes("<body"));
  assert.ok(rec.pages.options.scripts.length === 1 && rec.pages.options.css.length > 100);
  assert.ok(Object.keys(rec.pages.popup.assets).some(p => p.startsWith("icons/")));
  assert.equal(rec.omnibox.keyword, "veyra");
  assert.ok(rec.commands["open-in-veyra"].suggestedKey.includes("Alt"));
  assert.ok(rec.servers.length >= 1 && rec.servers[0].url.startsWith("https://"));
  assert.ok(rec.permissions.granted.includes("alarms") && rec.permissions.granted.includes("contextMenus"));
  assert.ok(!rec.background.scripts[0].includes("import "), "service worker modules are bundled");
  new Function(rec.background.scripts[0]);
  for (const slot of ["popup", "options"]) for (const code of rec[slot === "popup" ? "pages" : "pages"][slot].scripts) new Function(code);
  assert.ok(!rec.warnings.some(w => /not supported|ES module/i.test(w)), rec.warnings.join("\n"));
  assert.equal(actionAvailability({ ...rec, enabled: true, pages: rec.pages }, "off"), "");
});

test("the worker shim exposes alarms, menus, omnibox, commands and permissions", async () => {
  const { manifest, files } = readExtensionFolder(walk(root));
  const rec = parseChromeManifest(manifest, files);
  const posted = [];
  const fake = { postMessage: m => posted.push(m), onmessage: null };
  const c = new Function("self", buildExtensionShim(rec) + "\n;return self.chrome;")(fake);
  assert.equal(typeof c.alarms.create, "function");
  assert.equal(typeof c.omnibox.onInputEntered.addListener, "function");
  const cmds = await c.commands.getAll();
  assert.ok(cmds.some(x => x.name === "open-in-veyra"));
  let fired = null;
  c.alarms.onAlarm.addListener(a => { fired = a.name; });
  c.alarms.create("t", { delayInMinutes: 0.0001 });
  await new Promise(r => setTimeout(r, 150));
  assert.equal(fired, "t");
  c.contextMenus.create({ id: "m1", title: "One", contexts: ["page"] });
  const sync = posted.find(m => m.kind === "contextMenus.sync");
  assert.equal(sync.payload[0].id, "m1");
  let entered = null;
  c.omnibox.onInputEntered.addListener((t, d) => { entered = [t, d]; });
  fake.onmessage({ data: { __veyraEvent: "omnibox.onInputEntered", args: ["hello", "currentTab"] } });
  assert.deepEqual(entered, ["hello", "currentTab"]);
  let changed = null;
  c.storage.onChanged.addListener((ch, area) => { changed = [ch, area]; });
  fake.onmessage({ data: { __veyraEvent: "storage.onChanged", args: [{ k: { newValue: 1 } }, "local"] } });
  assert.equal(changed[1], "local");
  const answers = [];
  c.runtime.onMessage.addListener((m, s, send) => { send({ got: m }); });
  fake.postMessage = m => answers.push(m);
  fake.onmessage({ data: { __veyraMessage: 5, message: "hi" } });
  assert.deepEqual(answers.at(-1), { __veyraSendResponse: 5, response: { got: "hi" } });
  assert.ok(buildExtensionShim(rec).startsWith("self.chrome"));
  process.exitCode = process.exitCode || 0;
});
