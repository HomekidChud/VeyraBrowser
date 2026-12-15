import { build } from "esbuild";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.join(root, "web");
const outdir = path.join(web, "dist");
// The budget covers one more capability than it used to: pressing a page in
// the visitor's own relay browser (a consent wall's button acts on that
// browser, not on the document Veyra displays), which costs a few hundred
// gzip bytes of click plumbing. Everything else stays inside the old ceiling.
// The training-help prompt and its contribution sender add a few hundred
// bytes: a one-off question, a settings toggle and one small POST. Handing a
// download to the relay's own computer adds a capability check and one job
// POST, which is what lets a large file skip this tab entirely. Keeping a
// disconnected relay off a fresh signed-in session adds one unpair and the
// guard that stops stored credentials replacing a deliberately chosen relay.
// Saying that a Chromium relay engine has no browser to render with (an old,
// unsigned or Gatekeeper-blocked install) costs one capability check, one
// dedupe set and one warning line; the rest of the ceiling is untouched.
const maxGzipBytes = 198 * 1024;
const maxCssGzipBytes = 80 * 1024;

await fs.rm(outdir, { recursive: true, force: true });
const result = await build({
  entryPoints: [path.join(web, "src/app.js")],
  outdir,
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "browser",
  target: ["es2022"],
  minify: true,
  treeShaking: true,
  legalComments: "none",
  sourcemap: false,
  entryNames: "app",
  chunkNames: "chunk-[hash]",
  assetNames: "asset-[hash]",
  metafile: true,
  logLevel: "silent"
});

const appFile = path.join(outdir, "app.js");
const appBytes = await fs.readFile(appFile);
const gzipBytes = gzipSync(appBytes, { level: 9 }).byteLength;
if (gzipBytes > maxGzipBytes) {
  throw new Error(`Optimized Veyra app bundle is ${gzipBytes} gzip bytes; budget is ${maxGzipBytes}.`);
}
const digest = createHash("sha256").update(appBytes).digest("hex").slice(0, 16);
const bundleUrl = `./dist/app.js?v=${digest}`;

const cssEntry = path.join(outdir, "bundle.css");
const cssFiles = ["style.css", "extensions.css", "studio.css", "settings-deck.css", "velocity.css", "search-deck.css", "qr-open.css"];
await fs.writeFile(cssEntry, cssFiles.map(file => `@import "../styles/${file}";`).join("\n"));
await build({
  entryPoints: [cssEntry],
  bundle: true,
  minify: true,
  legalComments: "none",
  outfile: path.join(outdir, "app.css"),
  assetNames: "asset-[hash]",
  loader: { ".svg": "file" },
  logLevel: "silent"
});
await fs.rm(cssEntry, { force: true });
const cssFile = path.join(outdir, "app.css");
const cssBytes = await fs.readFile(cssFile);
const cssGzipBytes = gzipSync(cssBytes, { level: 9 }).byteLength;
if (cssGzipBytes > maxCssGzipBytes) throw new Error(`Optimized Veyra CSS is ${cssGzipBytes} gzip bytes; budget is ${maxCssGzipBytes}.`);
const cssDigest = createHash("sha256").update(cssBytes).digest("hex").slice(0, 16);
const cssUrl = `./dist/app.css?v=${cssDigest}`;

const bootstrapPath = path.join(web, "src/bootstrap.js");
let bootstrap = await fs.readFile(bootstrapPath, "utf8");
const appReference = /\$\{base\}(?:src\/app\.js\?v=[^`]+|dist\/app\.js\?v=[^`]+)/g;
if (!appReference.test(bootstrap)) throw new Error("Could not find the bootstrap app entry reference.");
bootstrap = bootstrap.replace(appReference, `\u0024{base}dist/app.js?v=${digest}`);
const cssReference = /\$\{base\}dist\/app\.css\?v=[^`]+/g;
if (!cssReference.test(bootstrap)) throw new Error("Could not find the aggregate CSS entry reference.");
bootstrap = bootstrap.replace(cssReference, `\u0024{base}dist/app.css?v=${cssDigest}`);
await fs.writeFile(bootstrapPath, bootstrap);
const bootstrapDigest = createHash("sha256").update(bootstrap).digest("hex").slice(0, 16);

for (const [htmlRelative, prefix] of [["index.html", "./"], ["browse/index.html", "../"]]) {
  const htmlPath = path.join(web, htmlRelative);
  let html = await fs.readFile(htmlPath, "utf8");
  const bootstrapTag = /<script src="(?:\.\/|\.\.\/)src\/bootstrap\.js\?v=[^"]+"><\/script>/;
  if (!bootstrapTag.test(html)) throw new Error(`Could not find the bootstrap script tag in web/${htmlRelative}.`);
  for (const [pattern, tag] of [
    [/<link rel="modulepreload" href="[^"]+">/, `  <link rel="modulepreload" href="${prefix}dist/app.js?v=${digest}">`],
    [/<link rel="preload" as="style" href="[^"]+">/, `  <link rel="preload" as="style" href="${prefix}dist/app.css?v=${cssDigest}">`]
  ]) {
    if (pattern.test(html)) html = html.replace(pattern, tag.trim());
    else html = html.replace(bootstrapTag, `${tag}\n  $&`);
  }
  const versionedBootstrap = /(<script src="(?:\.\/|\.\.\/)src\/bootstrap\.js)\?v=[^"]+("><\/script>)/;
  if (!versionedBootstrap.test(html)) throw new Error(`Could not version the bootstrap script in web/${htmlRelative}.`);
  html = html.replace(versionedBootstrap, `$1?v=${bootstrapDigest}$2`);
  await fs.writeFile(htmlPath, html);
}

const swPath = path.join(web, "sw.js");
let sw = await fs.readFile(swPath, "utf8");
if (!/^const CACHE = "veyra-browser-shell-[^"]+";/m.test(sw)) throw new Error("Could not find the service-worker cache version.");
const htmlBytes = await Promise.all(["index.html", "browse/index.html"].map(file => fs.readFile(path.join(web, file))));
const cacheHash = createHash("sha256").update(appBytes).update(cssBytes).update(bootstrap);
for (const bytes of htmlBytes) cacheHash.update(bytes);
const cacheVersion = cacheHash.digest("hex").slice(0, 16);
sw = sw.replace(/^const CACHE = "veyra-browser-shell-[^"]+";/m, `const CACHE = "veyra-browser-shell-${cacheVersion}";`);
const shellLine = sw.match(/^const SHELL = (\[[^\n]+\]);$/m);
if (!shellLine) throw new Error("Could not find the service-worker shell asset list.");
const shellAssets = JSON.parse(shellLine[1]).filter(asset => !asset.startsWith("./styles/") && !asset.startsWith("./dist/app.js?v=") && !asset.startsWith("./dist/app.css?v=") && !asset.startsWith("./src/bootstrap.js?v="));
shellAssets.push(`./src/bootstrap.js?v=${bootstrapDigest}`, bundleUrl, cssUrl);
sw = sw.replace(shellLine[0], `const SHELL = ${JSON.stringify(shellAssets)};`);
await fs.writeFile(swPath, sw);

const chunks = Object.keys(result.metafile.outputs).filter(file => /chunk-[\w-]+\.js$/.test(file));
console.log(`Bundled Veyra assets: JS ${appBytes.byteLength.toLocaleString()} bytes raw/${gzipBytes.toLocaleString()} gzip, CSS ${cssBytes.byteLength.toLocaleString()} raw/${cssGzipBytes.toLocaleString()} gzip; ${chunks.length} deferred JS chunk(s); app ${digest}, CSS ${cssDigest}, bootstrap ${bootstrapDigest}.`);
