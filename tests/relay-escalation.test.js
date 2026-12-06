import assert from "node:assert/strict";
import { keepProxyWithRelay, browserLaneAllowed } from "../web/src/relay-escalation.js";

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

assert.equal(browserLaneAllowed({ relayConnected: true }), false,
  "a connected relay keeps the session off the hosted Chromium lane");
assert.equal(browserLaneAllowed({ relayConnected: false }), true,
  "without a relay the browser lane still runs Chromium");
assert.equal(browserLaneAllowed(), true, "no arguments must not disable the lane");

console.log("Relay escalation checks passed");
