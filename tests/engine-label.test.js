import assert from "node:assert/strict";
import fs from "node:fs";
import { engineLabel } from "../web/src/engine-label.js";

// The site panel has to name the engine that actually carried the page. A
// connected relay fetches every document on the session, so calling that tab
// "Fast proxy" was wrong and hid the reason the user set the relay up.
const relay = engineLabel({ relayConnected: true, relayMode: "only", renderCapable: true });
assert.equal(relay.label, "Veyra Relay", "a connected relay names itself in the engine row");
assert.equal(relay.tone, "ok", "the relay row is the green one");
assert.match(relay.note, /renders pages/, "a relay that can render says so");

assert.equal(engineLabel({ relayConnected: true, relayMode: "only" }).tone, "ok",
  "a relay without render capability is still the carrying engine");
assert.equal(engineLabel({ relayConnected: true, relayMode: "only" }).label, "Veyra Relay");

assert.equal(engineLabel({ relayConnected: true, relayMode: "fallback" }).label, "Fast proxy",
  "a relay that reports it cannot carry the session does not claim the page");

assert.equal(engineLabel({ relayPending: true }).label, "Checking relay…",
  "an unread relay status is not reported as Fast proxy");
assert.equal(engineLabel({ relayPending: true }).pending, true, "the panel knows to refresh itself");
assert.equal(engineLabel({ relayPending: true }).tone, "", "a pending answer is not painted green");

assert.equal(engineLabel({ browserStreamed: true }).label, "Chromium (streamed)",
  "the hosted browser lane is named as Chromium");
assert.equal(engineLabel({ failoverReason: "breaker_open" }).label, "Fast proxy (limited — breaker_open)",
  "a named failover keeps its reason");
assert.equal(engineLabel({}).label, "Fast proxy", "a plain proxied page stays Fast proxy");

assert.equal(engineLabel({ localPage: "youtube" }).label, "Direct player",
  "the local YouTube player is direct, never proxy");
assert.equal(engineLabel({ directSite: true }).label, "Direct", "a direct site is direct");

assert.equal(engineLabel({ relayConnected: true, browserStreamed: true }).label, "Veyra Relay",
  "the relay wins over a streamed Chromium label while it carries the session");

const uiSource = fs.readFileSync(new URL("../web/src/ui.js", import.meta.url), "utf8");
const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
assert.match(uiSource, /<dt>Engine<\/dt><dd id="popEngine">\$\{engineMarkup\(engine\)\}<\/dd>/,
  "the site panel renders the engine row through the shared helper");
assert.match(uiSource, /if \(engine\.pending\) \{/, "the panel refreshes a pending relay answer");
assert.match(appSource, /function engineForTab\(t\) \{/, "the app exposes one engine answer per tab");
assert.match(appSource, /engineForTab, relayPending, primeRelayHealth/, "the UI bridge can ask for both");
assert.match(appSource, /return !!code && !!secret && relayHealth\.code !== code;/,
  "a session with no relay secret is never left on \"Checking relay…\"");
assert.match(uiSource, /function signInNote\(relayLane\) \{/,
  "the sign-in sentence is derived from the engine answer, not frozen at open");
assert.match(uiSource, /note\.textContent = signInNote\(now\.label === "Veyra Relay"\);/,
  "a panel that corrects its engine corrects the sign-in sentence too");

// The two Chromium relay engines name themselves only when this computer can
// render; a relay without a browser keeps the plain name.
const chromium = engineLabel({ relayConnected: true, relayMode: "only", renderCapable: true, pageEngine: "relay-chromium" });
assert.equal(chromium.label, "Relay Chromium", "the Chromium relay engine names itself");
assert.equal(engineLabel({ relayConnected: true, relayMode: "only", renderCapable: true, pageEngine: "relay-both" }).label,
  "Relay Chromium + Relay Proxy", "the combined engine names itself");
assert.equal(engineLabel({ relayConnected: true, relayMode: "only", renderCapable: false, pageEngine: "relay-chromium" }).label,
  "Veyra Relay", "a relay that cannot render does not claim Chromium");
// A Chromium engine with no browser on the relay is a degraded state, not a
// normal relay: the page did load (through the proxy half), so the row says
// both what carried it and why Chromium is missing.
const degraded = engineLabel({ relayConnected: true, relayMode: "only", renderCapable: false, pageEngine: "relay-chromium" });
assert.equal(degraded.tone, "warn", "a Chromium engine served by the proxy is flagged, not painted green");
assert.match(degraded.note, /Chromium unavailable/, "the row explains that the relay has no Chromium to give");
assert.match(degraded.note, /relay proxy/, "the row names the engine that actually carried the page");
assert.equal(engineLabel({ relayConnected: true, relayMode: "only", renderCapable: false, pageEngine: "relay-both" }).tone,
  "warn", "the combined engine is flagged the same way when it cannot render");
assert.equal(engineLabel({ relayConnected: true, relayMode: "only", renderCapable: false, pageEngine: "relay" }).tone,
  "ok", "a plain relay engine without render is not degraded, it never claimed Chromium");
assert.equal(engineLabel({ relayConnected: true, relayMode: "only", renderCapable: false }).tone,
  "ok", "no Chromium engine selected means nothing to warn about");
