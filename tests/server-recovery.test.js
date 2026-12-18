import assert from "node:assert/strict";
import fs from "node:fs";

// The shell must never trap a tab on a server that does not answer. Choosing
// "Local VeyraServer" used to save instantly, boot against a dead origin and
// reload forever with Settings unreachable. These checks read the real sources
// and lock the recovery path: a way back in the shell, no automatic reload on
// the recovery screen, a short failure for loopback, and a server choice that
// is only saved once it has answered.

const bootstrap = fs.readFileSync(new URL("../web/src/bootstrap.js", import.meta.url), "utf8");
const settings = fs.readFileSync(new URL("../web/src/settings.js", import.meta.url), "utf8");

// 1. An escape that works before anything else loads.
assert.match(bootstrap, /requestedServer === "hosted"/, "?server=hosted is handled in the shell");
assert.match(bootstrap, /chooseHostedServer/, "one place knows how to return to hosted Veyra");
assert.match(bootstrap, /saved\.serverMode = "automatic"/, "returning to hosted clears the saved mode");
assert.match(bootstrap, /localStorage\.removeItem\("veyra-api-endpoint"\)/, "returning to hosted drops the pinned endpoint");
assert.match(bootstrap, /pool\.mode = "auto"/, "returning to hosted also leaves a pinned local pool");

// 2. The recovery screen names the server and never reloads by itself.
const unavailable = bootstrap.slice(
  bootstrap.indexOf("const showApiUnavailable"),
  bootstrap.indexOf("// Resolve config/boot.json")
);
assert.ok(unavailable.length > 500, "the recovery screen exists");
assert.match(unavailable, /Veyra can't reach your server/, "a local server failure says so");
assert.match(unavailable, /Use hosted Veyra/, "the recovery screen always offers the way back");
assert.match(unavailable, /Tried: \$\{origin\}/, "it names the server it tried");
assert.doesNotMatch(unavailable, /setTimeout/, "the recovery screen must not reload on a timer");
assert.doesNotMatch(bootstrap, /try \{ location\.reload\(\); \} catch \{\}\s*\}, 15000\)/, "the old 15-second reload loop is gone");
assert.match(bootstrap, /showApiUnavailable\(\{ api: config\.primary, mode: savedServerMode\(\) \}\)/, "the failure carries the origin and mode");
assert.match(bootstrap, /localOnly/, "a loopback server is not waited on for 90 seconds");
assert.match(bootstrap, /Use hosted Veyra instead/, "the waking screen can be left for hosted Veyra");

// 2b. Both waiting screens can be left for a self-hosted Veyra. Reload now is
// no use when the server is down for good, so the escape is on the waking
// screen too, and it opens a panel that actually connects rather than a page
// of steps.
const waking = bootstrap.slice(
  bootstrap.indexOf("const showApiWaking"),
  bootstrap.indexOf("const showApiUnavailable")
);
assert.ok(waking.length > 500, "the waking screen exists");
assert.match(waking, /veyra-wake-private/, "the waking screen offers self-hosting");
assert.match(waking, /showPrivateConnect/, "it opens the connect panel");
assert.match(unavailable, /showPrivateConnect/, "the no-answer screen opens the same panel");

const panel = bootstrap.slice(
  bootstrap.indexOf("const showPrivateConnect"),
  bootstrap.indexOf("const bootParam")
);
assert.ok(panel.length > 1000, "the connect panel exists");
assert.match(panel, /veyra-own-server-url/, "the panel takes a server address");
assert.match(panel, /useOwnServer/, "connecting saves the server choice");
assert.match(panel, /serverInput\.value = ownServerDefault/, "the saved server fills the field, not the markup");
assert.match(panel, /veyra-own-relay-link/, "the panel takes a relay pairing link");
assert.match(panel, /relayPairingFrom/, "the pairing link is parsed rather than pasted through");
assert.match(panel, /location\.hash = `relay=/, "pairing hands the app its #relay= fragment");
assert.match(panel, /location\.reload\(\)/, "the app boots after connecting or pairing");
assert.match(panel, /openPrivateRelayGuide/, "the setup guide is still reachable from the panel");

const guideOpener = bootstrap.slice(
  bootstrap.indexOf("const openPrivateRelayGuide"),
  bootstrap.indexOf("const readSavedSettings")
);
assert.match(guideOpener, /window\.open\(PRIVATE_RELAY_GUIDE/, "the guide opens in a new tab");
assert.match(guideOpener, /location\.href = PRIVATE_RELAY_GUIDE/, "a refused new tab navigates in place instead");

// The server field must accept what Settings accepts, and nothing it would
// refuse: plain http only on loopback, https elsewhere.
const ownServer = bootstrap.slice(
  bootstrap.indexOf("const normalizeOwnServer"),
  bootstrap.indexOf("const ownServerDefault")
);
assert.match(ownServer, /protocol === "http:" && !LOOPBACK/, "plain http is loopback only");
assert.match(ownServer, /url\.username \|\| url\.password/, "credentials in the address are refused");
assert.match(ownServer, /return \{ url: url\.href\.replace/, "the saved address is the normalised origin");

const saveOwnServer = bootstrap.slice(
  bootstrap.indexOf("const useOwnServer"),
  bootstrap.indexOf("const RELAY_CODE")
);
assert.match(saveOwnServer, /localStorage\.setItem\("veyra-settings"/, "the choice lands in the settings the app reads");
assert.match(saveOwnServer, /serverMode = server\.local \? "local" : "custom"/, "a loopback server is saved as local, anything else as custom");
assert.match(saveOwnServer, /removeItem\("veyra-api-endpoint"\)/, "a stale pinned endpoint cannot answer instead");
assert.match(saveOwnServer, /pool\.pinned = ""/, "a pinned pool is released too");

// 3. Settings: the choice is a draft until Apply, and Apply checks the server.
assert.match(settings, /const SERVER_KEYS = \[/, "the server fields are grouped");
assert.match(settings, /let serverDraft = null/, "an unapplied choice is a draft");
assert.match(settings, /if \(SERVER_KEYS\.includes\(key\)\)/, "typing a server does not save it");
assert.match(settings, /discardServerDraft/, "a draft can be discarded");
assert.match(settings, /probeApiEndpoint/, "Apply checks /health before switching");
assert.match(settings, /That server is not answering/, "a dead server is explained instead of saved");
assert.match(settings, /mode === "automatic"/, "switching back to hosted is handled without a probe");
assert.match(settings, /select\("serverMode"[^\n]*server\.mode\)/, "the dropdown renders the draft value");

console.log("Server recovery checks passed");
