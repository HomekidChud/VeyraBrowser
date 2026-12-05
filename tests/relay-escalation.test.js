import assert from "node:assert/strict";
import { keepProxyWithRelay } from "../web/src/relay-escalation.js";

assert.equal(keepProxyWithRelay({ relayConnected: true, reason: "security-challenge" }), true,
  "a connected relay keeps a challenged host on the fast proxy");
assert.equal(keepProxyWithRelay({ relayConnected: true, reason: "security-check" }), true,
  "both spellings of the check are covered");
assert.equal(keepProxyWithRelay({ relayConnected: false, reason: "security-challenge" }), false,
  "without a relay the Chromium handoff still happens");
assert.equal(keepProxyWithRelay({ relayConnected: true, reason: "empty-spa-shell" }), false,
  "a blank shell is not a refusal the relay answers");
assert.equal(keepProxyWithRelay({ relayConnected: true, reason: "browser-required" }), false,
  "a missing browser feature still needs Chromium");
assert.equal(keepProxyWithRelay(), false, "no arguments means no change");

console.log("Relay escalation checks passed");
