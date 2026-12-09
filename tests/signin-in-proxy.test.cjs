"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

(async () => {
  const root = path.join(__dirname, "..");
  const app = fs.readFileSync(path.join(root, "web", "src", "app.js"), "utf8");
  const ui = fs.readFileSync(path.join(root, "web", "src", "ui.js"), "utf8");
  const settings = fs.readFileSync(path.join(root, "web", "src", "settings.js"), "utf8");
  const html = fs.readFileSync(path.join(root, "web", "index.html"), "utf8");

  assert.match(app, /chooseSignin\(t, target\)/, "veyra:signin must route through the sign-in loader");
  assert.match(app, /function chooseSignin\(t, url\)/, "the sign-in loader must be defined");
  assert.match(app, /function chooseSignin\(t, url\) \{\s*if \(interceptAccount\(url, t\.url\)\) return;/, "direct account routing must happen before a proxy request");
  assert.match(app, /startChromiumSignin\(t, url, hostOf\(url\)\)/, "generic sign-in must open in Chromium immediately");
  assert.match(app, /forceBrowser = forceBrowser \|\| secureSignin/);
  assert.match(app, /requireBrowser = requireBrowser \|\| secureSignin/);
  assert.match(app, /if \(requireBrowser\)[\s\S]*?renderError\(t, "lane", failure, \{ offerDirect: false \}\)/,
    "an unavailable Chromium lane must block sign-in rather than silently use Fast Proxy");

  const formRoute = app.slice(app.indexOf("function submitForm"), app.indexOf("function pushKeybindings"));
  assert.match(formRoute, /isSignInUrl\(action\) \|\| isSignInUrl\(t\.url\)/,
    "sign-in forms must be recognized before posting their fields");
  assert.ok(formRoute.indexOf("isSignInUrl(action)") < formRoute.indexOf("msg.entries"),
    "sign-in form data must be discarded before Fast Proxy form submission");
  assert.match(formRoute, /startChromiumSignin\(t, t\.url/);

  const providerRoute = app.slice(app.indexOf("export function showAccountOptions"), app.indexOf("function interceptAccount"));
  assert.match(providerRoute, /startChromiumSignin\(owner, target\.url, target\.provider\)/,
    "an explicit Chromium choice still opens GitHub and other providers there");
  assert.match(providerRoute, /startGoogleAuth\(owner, target\.url, original\)/,
    "Google OAuth follows the sign-in lane instead of always renting Chromium");
  assert.match(app, /function startGoogleAuth\(t, targetUrl, returnOrigin = "", provider = "Google"\)/,
    "the Google sign-in chooser must exist");
  assert.match(app, /if \(lane === "browser"\) \{ startChromiumSignin[\s\S]{0,900}relaySignin: true/,
    "with a relay connected, Google sign-in loads through the relay and arms its press mode");
  assert.match(app, /if \(!connected \|\| !relayCanPress\(\)\) \{ fallback\(\); return; \}/,
    "a relay that cannot press still falls back to Chromium rather than a passive snapshot");
  assert.ok(app.indexOf('t.relaySignin = false"') < 0, "relay sign-in state is owned by the loader");

  assert.ok(!app.includes("handleSigninHandoff"), "the sign-in handoff handler must be removed");
  assert.ok(!app.includes("handoffPolls"), "the cookie-jar watcher must be removed");
  assert.ok(!app.includes("openHandoffWindow"), "the handoff popup opener must be removed");
  assert.ok(!app.includes("params.get(\"veyra_handoff\")"), "the veyra_handoff return trip must be removed");
  assert.ok(!/function handoffBookmarklet|export function handoffBookmarklet/.test(ui), "the bookmarklet generator must be removed");
  assert.ok(!ui.includes("/api/handoff/cookies"), "ui.js must never reference the cookie import endpoint");
  assert.ok(!ui.includes("popHandoff"), "the site-info handoff button must be removed");
  assert.ok(!settings.includes("signinMode"), "the old cookie-handoff mode setting must be gone");
  assert.ok(!html.includes("signinDialog"), "the old cookie-handoff dialog must be gone");
  assert.ok(!app.includes("/api/handoff/cookies"), "the app must never call the cookie import endpoint");
  assert.ok(!app.includes("/api/handoff/login"), "the app must never call the handoff login endpoint");

  assert.match(ui, /Sign-in pages open in secure Chromium/, "the site-info popover must explain secure sign-in routing");
  assert.match(ui, /Sign in with Google in Chromium/, "the browser menu exposes immediate Chromium sign-in");
  assert.match(settings, /select\("signinLane", "Sign-in pages"/, "settings must expose the sign-in lane choice");
  assert.match(settings, /Secure Chromium keeps sign-in inside the hosted Browser Lane/, "settings must explain that Chromium is still the fallback lane");

  console.log("VeyraBrowser secure Chromium sign-in routing checks passed");
})().catch(error => { console.error(error); process.exitCode = 1; });
