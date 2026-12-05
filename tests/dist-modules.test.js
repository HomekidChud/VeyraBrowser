// The built app is served from web/dist, so every relative module specifier it
// keeps at runtime must resolve beside it. A specifier assembled from a
// variable escapes bundling and 404s in production (that is how the admin
// console stopped opening), so each one is checked here against the build.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "dist");
const failures = [];
const bundle = readFileSync(join(dist, "app.js"), "utf8");

const referenced = new Set();
for (const match of bundle.matchAll(/(?:from|import)\s*\(?\s*["'](\.\/[^"']+)["']/g)) {
  referenced.add(match[1]);
}

if (!referenced.size) failures.push("app.js has no relative module references, so this check cannot prove anything");

for (const specifier of referenced) {
  const [file] = specifier.split(/[?#]/);
  const target = join(dist, file.replace(/^\.\//, ""));
  if (!existsSync(target)) failures.push(`app.js imports ${specifier} but ${file.slice(2)} is not in dist/`);
}

if (/(?:from|import)\s*\(?\s*["']\.\/admin\.js["']/.test(bundle)) {
  failures.push("app.js still asks for ./admin.js beside dist/app.js instead of a chunk");
}

const lazy = readdirSync(dist).filter(name => /^chunk-.*\.js$/.test(name));
if (!lazy.length) failures.push("no bundle chunks were emitted, so the admin console cannot be split out");

if (failures.length) {
  console.error("dist module checks failed:\n" + failures.map(line => `  - ${line}`).join("\n"));
  process.exit(1);
}
console.log("dist module checks passed");
