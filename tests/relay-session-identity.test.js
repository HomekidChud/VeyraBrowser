import assert from "node:assert/strict";
import fs from "node:fs";

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const settingsSource = fs.readFileSync(new URL("../web/src/settings.js", import.meta.url), "utf8");

// Ending a browsing session must not make a running relay look disconnected.
// The pairing is kept in this browser, so Settings and the overview can still
// describe it, and the next session picks the same relay up.
assert.match(appSource, /const RELAY_IDENTITY_KEY = "veyra-relay-identity";/,
  "the relay pairing is remembered outside the session object");
assert.match(appSource, /function rememberRelayCreds\(session, \{ paused \} = \{\}\) \{/, "the app can record a pairing, and whether the visitor paused it");
assert.match(appSource, /if \(rememberRelayCreds\(state\.session\)\) addLog\("info", "Relay credentials kept for the next session/,
  "a session that carries a relay records it");
assert.match(appSource, /if \(!ephemeral && storedRelayCreds\(\)\) addLog\("info", "Your Veyra Relay is still paired and still running/,
  "ending a session says the relay stays paired");
assert.match(appSource, /rememberRelayCreds, storedRelayCreds, forgetStoredRelayCreds, pauseStoredRelayCreds,/,
  "the UI bridge can read, clear and pause the pairing");
assert.match(appSource, /void keepStoredRelay\(\);/, "a new session re-binds the relay the visitor connected");

assert.match(settingsSource, /async function storedRelayStatus\(stored\) \{/,
  "Settings can ask the relay about itself with no session");
assert.match(settingsSource, /if \(!session\?\.id\) \{\n    const stored = B\.storedRelayCreds\?\.\(\);\n    return stored \? storedRelayStatus\(stored\) : null;/,
  "the relay card falls back to the stored pairing instead of saying no relay");
assert.match(settingsSource, /if \(e\?\.status === 401 \|\| e\?\.status === 410\) \{ B\.forgetStoredRelayCreds\?\.\(\); return null; \}/,
  "a revoked or unknown pairing is forgotten rather than shown forever");

assert.match(appSource, /\|\| storedRelayCreds\(\);/,
  "the relay overview opens on the stored pairing after a session ends");
assert.match(appSource, /Your pairing with code \$\{esc\(masked\)\} was kept/,
  "the overview explains that the pairing survived instead of implying it is gone");

console.log("Relay session identity checks passed");
