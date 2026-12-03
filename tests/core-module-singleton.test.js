import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(root, "web/src");
const files = fs.readdirSync(sourceDir).filter(file => file.endsWith(".js"));
const imports = [];
for (const file of files) {
  const source = fs.readFileSync(path.join(sourceDir, file), "utf8");
  for (const match of source.matchAll(/from\s+["'](\.\/core\.js(?:\?[^"']*)?)["']/g)) {
    imports.push({ file, specifier: match[1] });
  }
}
const specifiers = [...new Set(imports.map(item => item.specifier))];
assert.ok(imports.length > 0, "frontend modules should import core.js");
assert.equal(specifiers.length, 1,
  `core.js must use one identical module URL so shared state/hooks stay singleton; found ${specifiers.join(", ")}`);
console.log(`Shared core module singleton check passed (${imports.length} imports).`);
