import assert from "node:assert/strict";
import fs from "node:fs";

const read = name => fs.readFileSync(new URL(`../web/src/${name}`, import.meta.url), "utf8");
const appSource = read("app.js");
const settingsSource = read("settings.js");
const uiSource = read("ui.js");

// A relay runs on the visitor's own computer. Losing a browsing session, a
// reload, or a new tab must not silently stop using it: the connection is
// re-applied to every new session, and only an explicit Disconnect ends it.
assert.match(appSource, /async function keepStoredRelay\(\) \{/,
  "there is one place that re-binds a session to the relay already connected");
assert.match(appSource, /if \(!session \|\| !stored\) return false;/,
  "there is one place that re-binds a session to the relay already connected");
assert.match(appSource, /if \(stored\.paused === true\) \{[\s\S]*?\/relay\/unpair[\s\S]*?Relay stayed disconnected for this session\./,
  "a relay the visitor disconnected is actively kept off a new session, not re-applied behind their back");
assert.match(appSource, /if \(already && relayHealth\.code === stored\.code\) return false;/,
  "a session that already carries the relay is left alone instead of pairing again");
assert.match(appSource, /if \(sessionCode && sessionCode !== stored\.code\) return false;/,
  "a stored relay never overwrites a different relay the session deliberately paired");
assert.match(appSource, /\/api\/session\/\$\{encodeURIComponent\(session\.id\)\}\/relay\/pair/,
  "re-binding uses the same pairing endpoint a share link uses");
assert.match(appSource, /Relay reconnected to this session; it stays connected until you disconnect it\./,
  "the log says the connection is meant to last");

// Disconnecting is remembered as a decision, not as a lost connection.
assert.match(appSource, /function pauseStoredRelayCreds\(paused = true\) \{/,
  "the pairing can be paused without throwing the credentials away");
assert.match(appSource, /const keepPaused = paused === undefined \? previous\.paused === true && previous\.code === code : paused === true;/,
  "recording a pairing keeps a pause that was already made for the same relay");

// The UI: a button to open the live view, and a button to disconnect.
assert.match(settingsSource, /data-act="openRelayOverview">Open relay overview<\/button>/,
  "the relay card can open the live relay view");
assert.match(settingsSource, /data-act="disconnectRelay">Disconnect relay<\/button>/,
  "the relay card can disconnect the relay");
assert.match(settingsSource, /data-act="reconnectRelay">Connect relay<\/button>/,
  "a disconnected relay can be reconnected in one click");
assert.match(settingsSource, /case "disconnectRelay": \{[\s\S]*?\/relay\/unpair/,
  "disconnecting tells the server to end this session's binding");
assert.match(settingsSource, /case "disconnectRelay": \{[\s\S]*?B\.pauseStoredRelayCreds\?\.\(true\)/,
  "and stops it being re-applied to later sessions");
assert.match(settingsSource, /case "reconnectRelay": \{[\s\S]*?B\.pauseStoredRelayCreds\?\.\(false\)/,
  "reconnecting un-pauses the same pairing");
assert.match(settingsSource, /stored\?\.paused\n\s*\? `<p class="muted small">Relay disconnected/,
  "the card explains a disconnected relay instead of saying none was ever paired");
assert.match(settingsSource, /only Disconnect relay ends it/,
  "the card says the connection is sticky");

// The site panel is where a visitor actually is when they wonder about it.
assert.match(uiSource, /id="popRelayView">Open relay overview<\/button>/,
  "the site panel has a button to open the relay view");
assert.match(uiSource, /p\.querySelector\("#popRelayView"\)\?\.addEventListener\("click", \(\) => \{ closeFloating\(\); B\.openRelayView\?\.\(\); \}\);/,
  "and it opens without leaving the page");

// Opening the view works from a session or from the kept pairing.
assert.match(appSource, /function openRelayView\(\) \{/,
  "there is one entry point for the live relay view");
assert.match(appSource, /: storedRelayCreds\(\);\n  if \(!creds\?\.code \|\| !creds\?\.secret\) \{/,
  "the view falls back to the pairing kept after a session ended");

console.log("Relay sticky connection checks passed");
