import fs from "node:fs";
import { execFileSync } from "node:child_process";

// Some browser tests assert against the server half of a feature (the relay
// program, the proxy route that answers it). Locally the two repositories sit
// side by side, but CI checks out only this one, so the sibling copy is often
// missing — and then the whole check job died on ENOENT instead of testing
// anything. Fall back to the published file the browser itself downloads when
// it pairs a relay, so CI tests exactly what a visitor receives.
const PUBLISHED = rel => `https://raw.githubusercontent.com/HomekidChud/VeyraServer/main/${rel}`;

export function readServerFile(rel) {
  try {
    return fs.readFileSync(new URL(`../../veyraserver/${rel}`, import.meta.url), "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return execFileSync("curl", ["-fsSL", "--max-time", "30", PUBLISHED(rel)], { encoding: "utf8" });
}
