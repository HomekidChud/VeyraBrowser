import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

const sw = read("web/sw.js");
const index = read("web/index.html");
const browse = read("web/browse/index.html");
const bootstrap = read("web/src/bootstrap.js");

const token = (source, pattern) => (source.match(pattern) || [])[1];

test("the service worker never serves code from the cache while the network answers", () => {
  // Cache-first code is what let a deploy look successful while every
  // returning visitor kept running the previous build: the shell ?v= token is
  // hand-edited, so a missed bump pinned old scripts indefinitely.
  const codeBranch = sw.slice(sw.indexOf("const isCode"), sw.indexOf("const network = fetch(request)"));
  assert.ok(codeBranch.includes("const isCode = /^(?:src|styles)"), "code paths are identified explicitly");
  assert.match(codeBranch, /await fetch\(request\)/);
  assert.match(codeBranch, /if \(fresh && fresh\.ok\) cache\.put/);
  assert.match(codeBranch, /catch \{\s*return cached \|\| Response\.error\(\);/);
  assert.doesNotMatch(codeBranch, /return cached;\s*\n\s*const network/);
});

test("every shell entry point agrees on one version token", () => {
  const shellVersion = token(sw, /const CACHE = "veyra-browser-shell-v([^"]+)"/);
  assert.ok(shellVersion, "sw.js declares a shell cache version");
  assert.match(sw, new RegExp(`veyra-browser-shell-v${shellVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.ok(sw.includes(`./src/bootstrap.js?v=${shellVersion}`), "sw.js precaches the same bootstrap build");

  const indexVersion = token(index, /src\/bootstrap\.js\?v=([^"]+)"/);
  const browseVersion = token(browse, /src\/bootstrap\.js\?v=([^"]+)"/);
  const appVersions = [...bootstrap.matchAll(/src\/app\.js\?v=([^`"]+)`/g)].map((m) => m[1]);
  assert.equal(indexVersion, shellVersion);
  assert.equal(browseVersion, shellVersion);
  assert.ok(appVersions.length >= 1);
  for (const version of appVersions) assert.equal(version, shellVersion, "bootstrap loads the same build it was served as");
});
