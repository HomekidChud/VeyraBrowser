"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const app = fs.readFileSync(path.join(root, "web", "src", "app.js"), "utf8");
const core = fs.readFileSync(path.join(root, "web", "src", "core.js"), "utf8");
const settings = fs.readFileSync(path.join(root, "web", "src", "settings.js"), "utf8");

// The lane is a user setting: relay (default), secure Chromium, or proxy only.
assert.match(core, /signinLane: "relay"/, "sign-in lane must default to the relay");
assert.match(settings, /select\("signinLane", "Sign-in pages"/, "the VPN settings must offer the sign-in lane choice");
for (const value of ["relay", "browser", "proxy"]) {
  assert.match(settings, new RegExp(`\\["${value}", `), `the sign-in lane select must offer ${value}`);
}

assert.match(app, /function signinLane\(\)/, "the lane reader must exist");
assert.match(app, /return \["relay", "browser", "proxy"\]\.includes\(lane\) \? lane : "relay";/,
  "an unknown stored lane must fall back to relay");

const choose = app.slice(app.indexOf("function chooseSignin"), app.indexOf("function startProxySignin"));
assert.match(choose, /if \(lane === "proxy"\) \{ startProxySignin\(t, url\); return; \}/,
  "proxy-only lane must load sign-in through the proxy");
assert.match(choose, /if \(lane === "browser"\) \{ startChromiumSignin\(t, url, hostOf\(url\)\); return; \}/,
  "the Chromium lane must keep opening secure Chromium");
assert.match(choose, /void relayConnectedForSession\(\)\.then\(connected => \{/,
  "the relay lane must check whether a relay is connected");
assert.match(choose, /if \(connected\) startProxySignin\(t, url\);\s*else startChromiumSignin\(t, url, hostOf\(url\)\);/,
  "a missing relay must still fall back to secure Chromium");

const proxy = app.slice(app.indexOf("function startProxySignin"), app.indexOf("function launcherDownloadAction"));
assert.match(proxy, /loadInTab\(t, targetUrl, \{ loadFrame: true, allowAccount: true, record: null \}\)/,
  "relay sign-in must reuse the normal tab loader without forcing a lane");
assert.match(proxy, /through your relay/, "the user must be told the relay is being used");

// Without a connected relay, sign-in stays blocked rather than silently proxied.
assert.match(app, /const secureSignin = !allowAccount && lane !== "proxy" && !signinRelayReady && isSignInUrl\(url\);/,
  "sign-in must stay secured unless the lane allows otherwise");
assert.match(app, /signinRelayReady = lane === "proxy" \|\| await relayConnectedForSession\(\)\.catch\(\(\) => false\);/,
  "only a live relay may satisfy the relay lane");

console.log("VeyraBrowser sign-in lane checks passed");
