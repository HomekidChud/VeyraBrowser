/**
 * The relay is a search lane, not a fourth-party engine: choosing it means the
 * query travels down this computer's relay, so the engine sees the visitor's
 * connection. These checks keep the option in the picker, wired to the relay
 * fetch path, and described in the settings card.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const core = readFileSync(new URL("../web/src/core.js", import.meta.url), "utf8");
const app = readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const settings = readFileSync(new URL("../web/src/settings.js", import.meta.url), "utf8");

test("the search engine list offers the relay on this computer", () => {
  assert.match(core, /relay: \{ name: "Veyra Relay \(my computer\)", url: "", relay: true \}/,
    "the picker has a relay entry that carries no remote URL");
  assert.match(settings, /k === "relay" \? "Searches down the Veyra Relay running on your computer/,
    "the settings card explains what the relay engine does");
});

test("choosing the relay engine searches through the relay lane", () => {
  assert.match(app, /function searchUsesRelay\(tab = activeTab\(\)\) \{/,
    "one helper answers whether search rides the relay");
  assert.match(app, /if \(String\(tab\?\.searchEngine \|\| settings\.searchEngine \|\| ""\) === "relay"\) return true;/,
    "the relay engine overrides the convenience switch");
  const uses = app.match(/searchUsesRelay\(/g) || [];
  assert.ok(uses.length >= 3, "both the results fetch and the media preview consult it");
  assert.doesNotMatch(app, /if \(previewSid && settings\.searchViaRelay !== false\)/,
    "the media preview no longer ignores the relay engine");
  assert.doesNotMatch(app, /const relayParams = searchSid && settings\.searchViaRelay !== false/,
    "the results fetch no longer ignores the relay engine");
});
