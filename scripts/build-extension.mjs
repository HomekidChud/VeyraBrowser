// Packages launcher-extension/ into web/downloads/veyra-launcher.zip and dist/veyra-extension.zip.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = resolve(root, "launcher-extension");
const version = JSON.parse(readFileSync(resolve(src, "manifest.json"), "utf8")).version;
mkdirSync(resolve(root, "dist"), { recursive: true });
for (const out of [resolve(root, "dist/veyra-extension.zip"), resolve(root, "web/downloads/veyra-launcher.zip")]) {
  if (existsSync(out)) rmSync(out);
  execFileSync("zip", ["-r", "-q", "-X", out, ".", "-x", "INSTALL.txt~", "*.DS_Store"], { cwd: src });
  console.log(`built ${out} (v${version})`);
}
