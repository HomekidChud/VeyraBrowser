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
