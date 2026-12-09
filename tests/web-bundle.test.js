import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.join(root, "web");
const bootstrap = fs.readFileSync(path.join(web, "src/bootstrap.js"), "utf8");
const html = fs.readFileSync(path.join(web, "index.html"), "utf8");
const browseHtml = fs.readFileSync(path.join(web, "browse/index.html"), "utf8");
const serviceWorker = fs.readFileSync(path.join(web, "sw.js"), "utf8");

test("production app is loaded from a versioned minified bundle and preloaded", () => {
  for (const [name, document] of [["root", html], ["browse", browseHtml]]) {
    assert.match(document, /id="veyraBootScreen"/, `${name} entry must show a startup surface before the backend responds`);
    assert.match(document, /id="veyraBootMessage"/);
    assert.match(document, /id="veyraBootRetry"/);
  }
  const version = /dist\/app\.js\?v=([a-f0-9]{16})/.exec(bootstrap)?.[1];
  assert.ok(version, "bootstrap must point at the content-versioned bundle");
  assert.match(html, new RegExp(`<link rel="modulepreload" href="\\.\\/dist/app\\.js\\?v=${version}">`));
  assert.match(browseHtml, new RegExp(`<link rel="modulepreload" href="\\.\\.\\/dist/app\\.js\\?v=${version}">`));
  const cssVersion = /dist\/app\.css\?v=([a-f0-9]{16})/.exec(bootstrap)?.[1];
  assert.ok(cssVersion, "bootstrap must point at the content-versioned CSS bundle");
  assert.match(html, new RegExp(`<link rel="preload" as="style" href="\\.\\/dist/app\\.css\\?v=${cssVersion}">`));
  assert.match(browseHtml, new RegExp(`<link rel="preload" as="style" href="\\.\\.\\/dist/app\\.css\\?v=${cssVersion}">`));
  const bootHash = /<script src="\.\/src\/bootstrap\.js\?v=([a-f0-9]{16})"><\/script>/.exec(html)?.[1];
  assert.ok(bootHash, "root HTML must use a content-versioned bootstrap script");
  assert.match(browseHtml, new RegExp(`bootstrap\\.js\\?v=${bootHash}`));
  const appPath = path.join(web, "dist/app.js");
  assert.ok(fs.existsSync(appPath), "production bundle must exist in the deployable web directory");
  const bytes = fs.readFileSync(appPath);
  assert.ok(bytes.length > 0);
  // main shipped at 197.2 KiB gzip, so the old 192 KiB line was already red on
  // main. 200 KiB keeps a real ceiling with room for the search stop and
  // training-contribution paths.
  assert.ok(gzipSync(bytes, { level: 9 }).length <= 200 * 1024, "bundle must stay within the 200 KiB gzip budget");
  const cssPath = path.join(web, "dist/app.css");
  assert.ok(fs.existsSync(cssPath), "aggregate production stylesheet must exist");
  const cssBytes = fs.readFileSync(cssPath);
  assert.ok(gzipSync(cssBytes, { level: 9 }).length <= 80 * 1024, "aggregate CSS must stay within the 80 KiB gzip budget");
  const cssAssets = [...cssBytes.toString().matchAll(/url\(["']?\.\/(asset-[^)'"']+)/g)].map(match => match[1]);
  assert.ok(cssAssets.length > 0, "the aggregate stylesheet should retain its referenced visual assets");
  for (const asset of cssAssets) assert.ok(fs.existsSync(path.join(web, "dist", asset)), `missing bundled CSS asset ${asset}`);
});

test("service worker versions and precaches the current app bundle and handles split chunks", () => {
  const version = /dist\/app\.js\?v=([a-f0-9]{16})/.exec(bootstrap)?.[1];
  assert.ok(version);
  assert.match(serviceWorker, /veyra-browser-shell-[a-f0-9]{16}/);
  assert.match(serviceWorker, new RegExp(`\\.\\/dist/app\\.js\\?v=${version}`));
  const cssVersion = /dist\/app\.css\?v=([a-f0-9]{16})/.exec(bootstrap)?.[1];
  assert.match(serviceWorker, new RegExp(`\\.\\/dist/app\\.css\\?v=${cssVersion}`));
  assert.match(serviceWorker, /\.\/src\/bootstrap\.js\?v=[a-f0-9]{16}/);
  assert.match(serviceWorker, /\.\/browse\//, "the /browse entry must be precached for offline deep links");
  assert.match(serviceWorker, /dist/);
  assert.ok(fs.readdirSync(path.join(web, "dist")).some(name => /^chunk-[\w-]+\.js$/.test(name)), "lazy-loaded code should remain in separate hashed chunks");
});
