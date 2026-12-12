import assert from "node:assert/strict";
import fs from "node:fs";

// The relay overview and the page engine are wired in three places that have to
// agree: the address the visitor types, the view the app renders, and the
// Settings choice that decides which engine loads pages. These checks are
// structural on purpose — the app runs in a browser, but a missing hook or a
// missing container is exactly the class of bug that ships silently.

const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("web/src/app.js");
const settingsSource = read("web/src/settings.js");
const core = read("web/src/core.js");
const shell = read("web/index.html");
const browse = read("web/browse/index.html");

// Address → view
assert.match(app, /veyra:\\\/\\\/relay-overview\\\//, "veyra://relay-overview is recognised in the address bar");
assert.match(app, /"relay-overview": \{ title: "Relay overview"/, "the overview is an internal view");
assert.match(app, /relay: \{ secret: safeDecode\(relayView\[1\]\), code: safeDecode\(relayView\[2\]\) \}/, "the secret and code come from the address in that order");
assert.match(app, /openInternal\(r\.view, \{ tab, section: r\.section, push, relay: r\.relay \}\)/, "the credentials reach the view");
assert.match(app, /"relay-overview": \(\) => renderRelayOverview\(t\)/, "the view has a renderer");
assert.match(app, /"relay-overview": "relay-overview"/, "the route can be reopened without the credentials in the URL");

// Container in both shells (the app exists at /web/ and /web/browse/)
for (const [name, html] of [["web/index.html", shell], ["web/browse/index.html", browse]]) {
  assert.match(html, /id="view-relay-overview"/, `${name} has the overview container`);
  assert.match(html, /id="relayOverviewPanel"/, `${name} has the overview panel`);
}

// Live data, authenticated like the relay itself, never polling a hidden tab
assert.match(app, /\/api\/relay\/overview\?code=/, "the overview asks the server for live relay state");
assert.match(app, /headers: \{ "x-veyra-relay-secret": creds\.secret \}/, "the secret travels in a header, never in the URL");
assert.match(app, /if \(activeTab\(\) === tab && tab\.view === "relay-overview"\) paint\(\); else stopRelayOverviewPolling\(\)/, "polling stops when the view is left");
assert.match(app, /if \(!box\.querySelector\("\.rl-grid"\)\) box\.innerHTML = relayOverviewMarkup/, "a dropped refresh keeps a dashboard that is already on screen");
assert.match(app, /if \(t\.view !== "relay-overview"\) stopRelayOverviewPolling\(\);/, "changing tab stops the timer");
assert.doesNotMatch(app, /relayOverviewMarkup[\s\S]{0,4000}creds\.secret/, "the secret is never rendered into the page");

// Settings → System and engine: the three engines, Relay first and default
assert.match(settingsSource, /select\("pageEngine", "Page engine"/, "Settings has a page engine choice");
assert.match(settingsSource, /\[\["relay", "Relay Proxy \(my computer\)"\], \["relay-chromium", "Relay Chromium \(my computer\)"\], \["relay-both", "Relay Chromium \+ Relay Proxy \(my computer\)"\], \["proxy", "Fast proxy"\], \["browser", "Chromium \(browser lane\)"\], \["auto", "Automatic"\]\]/, "Relay Proxy, Relay Chromium, both together, Fast proxy and Chromium are all offered");
assert.match(settingsSource, /data-act="openRelayOverview"/, "Settings can open the overview with live credentials");
assert.match(settingsSource, /hooks\.openRelayOverview\?\.\(creds\.secret, creds\.code\)/, "the overview is opened with the live pair");
assert.match(core, /pageEngine: "relay"/, "Relay is the default engine");
assert.match(core, /if \(!\["relay", "relay-chromium", "relay-both", "proxy", "browser", "auto"\]\.includes\(obj\.pageEngine\)\) obj\.pageEngine = "relay";/, "stored settings migrate onto the new engine");

// The engine decides the lane, and a connected relay is final
assert.match(app, /function pageEngine\(\)/, "the engine is read in one place");
assert.match(app, /if \(relayPinned\(\)\) return \{ \.\.\.RELAY_LANE \};/, "a connected relay pins every page to the relay lane");
assert.match(app, /if \(base\.relay\) return base;/, "the relay lane never escalates to Chromium");
assert.match(app, /if \(isRelayEngine\(engine\) \|\| engine === "proxy" \|\| relayPinned\(\)\) return "FAST_PROXY";/, "the capability probe does not ask for Chromium on the relay lane");
assert.match(app, /if \(isRelayEngine\(engine\)\) requested\.relayOnly = true;/, "the relay choice is sent to the session");
assert.match(app, /else if \(engine === "browser"\) requested\.relayOnly = false;/, "only an explicit Chromium choice opts out of the relay");

console.log("Relay overview and page engine checks passed");
