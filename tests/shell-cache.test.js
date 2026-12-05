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
  assert.ok(codeBranch.includes("const isCode = /^(?:src|styles|dist)"), "code paths are identified explicitly");
  assert.match(codeBranch, /await fetch\(request\)/);
  assert.match(codeBranch, /if \(fresh && fresh\.ok\) cache\.put/);
  assert.match(codeBranch, /catch \{\s*return cached \|\| Response\.error\(\);/);
  assert.doesNotMatch(codeBranch, /return cached;\s*\n\s*const network/);
});

test("every shell entry point agrees on one version token", () => {
  const cacheName = token(sw, /const CACHE = "veyra-browser-shell-([^"]+)"/);
  assert.ok(cacheName, "sw.js declares a shell cache version");
  const bootstrapVersion = token(sw, /src\/bootstrap\.js\?v=([^"]+)"/);
  const appVersion = token(sw, /dist\/app\.js\?v=([^"]+)"/);
  assert.ok(bootstrapVersion && appVersion, "sw.js precaches the shell build");
  assert.equal(token(index, /src\/bootstrap\.js\?v=([^"]+)"/), bootstrapVersion);
  assert.equal(token(browse, /src\/bootstrap\.js\?v=([^"]+)"/), bootstrapVersion);
  assert.equal(token(index, /dist\/app\.js\?v=([^"]+)"/), appVersion);
  assert.equal(token(browse, /dist\/app\.js\?v=([^"]+)"/), appVersion);
  const loaded = [...bootstrap.matchAll(/dist\/app\.js\?v=([^`"]+)`/g)].map((m) => m[1]);
  assert.ok(loaded.length >= 1);
  for (const version of loaded) assert.equal(version, appVersion, "bootstrap loads the build the shell precaches");
});

test("a navigation always revalidates the document before using the cache", () => {
  // Cache-first documents pinned the previous build: the HTML names the script
  // tokens, so a cached page kept loading the old bundle after a deploy.
  const navigationBranch = sw.slice(sw.indexOf("// Navigations:"));
  assert.match(navigationBranch, /const response = await fetch\(request\)/);
  assert.match(navigationBranch, /catch \{\s*return \(await cache\.match\(request, \{ ignoreSearch: true \}\)\)/);
  assert.doesNotMatch(navigationBranch, /const cachedPage = await cache\.match/);
  assert.doesNotMatch(navigationBranch, /return cachedPage;/);
});
