import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

// Some browser tests assert against the server half of a feature (the relay
// program, the proxy route that answers it). Locally the two repositories sit
// side by side, but CI checks out only this one, so the sibling copy is often
// missing — and then the whole check job died on ENOENT instead of testing
// anything. Fall back to the published file the browser itself downloads when
// it pairs a relay, so CI tests exactly what a visitor receives.
const PUBLISHED = rel => `https://raw.githubusercontent.com/HomekidChud/VeyraServer/main/${rel}`;
// The sibling checkout has been cloned under each of these names, and a test
// that silently read published main instead of the working tree hid a change
// that had not shipped yet.
const SIBLINGS = ["../../VeyraServer", "../../veyraserver", "../../veyra-server"];
const here = path.dirname(fileURLToPath(import.meta.url));

export function readServerFile(rel) {
  for (const sibling of SIBLINGS) {
    const candidate = path.resolve(here, sibling, rel);
    try {
      return fs.readFileSync(candidate, "utf8");
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  return execFileSync("curl", ["-fsSL", "--max-time", "30", PUBLISHED(rel)], { encoding: "utf8" });
}

/** True when the assertion is reading the working tree, not the published file. */
export function readsLocalServer() {
  return SIBLINGS.some(sibling => fs.existsSync(path.resolve(here, sibling, "package.json")));
}
