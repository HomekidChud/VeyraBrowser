import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");

const manifest = read("web/src/extension-manifest.js");
const bundle = read("web/src/extension-bundle.js");
const extensions = read("web/src/extensions.js");
const actions = read("web/src/extension-actions.js");
const css = read("web/styles/extensions.css");
const runner = read("web/ext-page/runner.js");

test("side_panel manifests are parsed into a docked page slot", () => {
  assert.match(manifest, /manifest\.side_panel\?\.default_path/);
  assert.match(manifest, /manifest\.sidebar_action\?\.default_panel/);
  assert.match(manifest, /\["sidepanel", sidePanelPath\]/);
});

test("page paths keep their query string", () => {
  assert.match(manifest, /split\(\/\[\?#\]\/\)/);
  assert.match(manifest, /pages\[slot\] = \{ path, query,/);
  assert.match(runner, /init\.query/);
  assert.match(extensions, /query: opts\.query \|\| page\.query \|\| ""/);
  assert.match(extensions, /hash: opts\.hash \|\| ""/);
  assert.match(runner, /init\.hash/);
});

test("importScripts() is inlined so blob workers keep their shared files", () => {
  assert.match(bundle, /function expandImportScripts/);
  assert.match(bundle, /importScripts\(\) could not find/);
  assert.match(bundle, /IMPORT_CALL\.test\(raw\)/);
  assert.doesNotMatch(manifest, /blob workers cannot resolve/);
});

test("chrome.sidePanel is a real namespace, not a lenient stub", () => {
  assert.match(manifest, /var sidePanel = \{/);
  assert.match(manifest, /open: function \(options, cb\)/);
  assert.match(manifest, /base\.sidePanel = sidePanel|sidePanel: sidePanel/);
  assert.doesNotMatch(manifest, /sidePanel: 1,/);
  assert.match(manifest, /"tabs", "scripting", "sidePanel"/);
});

test("a side-panel extension opens on icon click and from the card", () => {
  assert.match(extensions, /rec\.pages\?\.sidepanel && stateOf\(id\)\.sidepanel !== ""/);
  assert.match(extensions, /openExtPage\(extension, "sidepanel"\)/);
  assert.match(extensions, /\["sidepanel", "Open panel"\]/);
  assert.match(extensions, /const docked = slot === "sidepanel"/);
  assert.match(actions, /if \(extension\.pages\?\.sidepanel\) return "";/);
});

test("the docked host has a close button and its own geometry", () => {
  assert.match(extensions, /ext-page-close/);
  assert.match(css, /\.ext-page-host\.is-sidepanel\{/);
  assert.match(css, /\.ext-page-host\.is-sidepanel \.ext-page-frame\{width:100%;height:100%\}/);
});

test("sidePanel RPCs are routed by the host", () => {
  assert.match(extensions, /case "sidePanel\.open"/);
  assert.match(extensions, /case "sidePanel\.setOptions"/);
  assert.match(extensions, /case "sidePanel\.getOptions"/);
  assert.match(extensions, /Deliberately no `enabled` key/);
});

test("an options page can always be dismissed from inside the dialog", () => {
  // OpenAI-style install flows open options on install; without a close control
  // the full-viewport dialog covered the browser with only Escape as an exit.
  assert.match(extensions, /if \(!popup\) \{\s*\n\s*const close = document\.createElement\("button"\);/);
  assert.match(extensions, /close\.setAttribute\("aria-label", `Close \$\{rec\.name\} \$\{docked \? "panel" : "options"\}`\)/);
  assert.match(css, /\.ext-page-host\.is-options \.ext-page-close\{/);
});

test("a toolbar action is not reported unsupported when its popup builds at runtime", () => {
  assert.match(actions, /const popupPath = extension\.action\.defaultPopup/);
  assert.match(actions, /Object\.hasOwn\(extension\.files \|\| \{\}, popupPath\)/);
  assert.match(extensions, /actionAvailability\(\{ \.\.\.d, pages: d\.kind === "chrome" \? chromeRecord\(d\)\.pages : undefined \}/);
});
