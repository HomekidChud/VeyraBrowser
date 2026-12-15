import assert from "node:assert/strict";
import fs from "node:fs";
import { relayRenderDecision } from "../web/src/relay-escalation.js";
import { readServerFile } from "./server-source.js";

// A page that needs a real browser in relay-only mode has exactly one correct
// renderer: the visitor's own browser, driven by their relay. Hosted Chromium
// answers from Veyra's address and a plain fetch cannot run the page at all.
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: true, reason: "security-check" }), "render",
  "a relay that can render takes over a security check");
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: true, reason: "security-challenge" }), "render",
  "both spellings of the check are covered");
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: true, reason: "browser-required", hostNeedsBrowser: true }), "render",
  "a host that needs Chromium is rendered by the relay too");
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: true, explicitBrowser: true }), "render",
  "an explicit browser request is honoured by the relay");
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: false, reason: "security-check" }), "outdated",
  "a relay program that cannot render is reported as out of date, not handed the page");
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: true, reason: "security-check", alreadyTried: true }), "stay",
  "a render that already ran for this load is not repeated");
assert.equal(relayRenderDecision({ relayOnly: true, renderCapable: true, reason: "empty-spa-shell" }), "stay",
  "a soft blank-shell hint does not open a browser");
assert.equal(relayRenderDecision({ relayOnly: false, renderCapable: true, reason: "security-check" }), "stay",
  "without a relay the usual Chromium path is untouched");
assert.equal(relayRenderDecision(), "stay", "no arguments means no change");

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");
const coreSource = fs.readFileSync(new URL("../web/src/core.js", import.meta.url), "utf8");
const relaySource = readServerFile("relay/veyra-relay.js");

assert.match(coreSource, /if \(mode === "view" && opts\.render\) params\.push\("render=1"\)/,
  "the render flag is a document-only proxy parameter");
assert.match(appSource, /const relayRender = !laneOwnsTab && mode === "view" && !!tab\?\.relayRender && relayRendersPages\(\)/,
  "only a relay-rendered tab on the primary lane asks the server to render");
assert.match(appSource, /function relayRendersPages\(\) \{\n  return relayOnlyActive\(\) && \(relayHealth\.caps \|\| \[\]\)\.includes\("render"\);/,
  "the client reads the render capability the relay advertises");
assert.match(appSource, /function renderWithRelay\(t, url\) \{/,
  "the tab re-requests its document through the relay's own browser");
assert.match(appSource, /if \(relayOnlyActive\(\) && relayNeedsRender\(url\)\)/,
  "a must-have-Chromium host renders on the first try instead of loading a dead proxy page");
// Google answers a plain fetch of /search with its "unusual traffic" page, so a
// relay carrying the session renders that one address too — but only through the
// relay list, so ordinary Google traffic is not sent to hosted Chromium.
assert.match(appSource, /function relayNeedsRender\(url\) \{\n  return hostNeedsRealBrowser\(url\) \|\| isGoogleSearchUrl\(url\);\n\}/,
  "a Google search page is relay-rendered alongside the Chromium-only hosts");
assert.match(appSource, /hostNeedsBrowser: relayNeedsRender\(url\)/,
  "the render decision is told a Google search needs a browser");
// A relay can be connected and still advertise no render capability (an old
// install, or a macOS build Gatekeeper never let start). Serving every page
// through the relay proxy without saying so made "Relay Chromium" look broken
// and identical to the plain proxy.
assert.match(appSource, /const relayChromiumMissing = \(\) => \{\n  const engine = pageEngine\(\);\n  return \(engine === "relay-chromium" \|\| engine === "relay-both"\) && relayOnlyActive\(\) && !relayRendersPages\(\);\n\};/,
  "a selected Chromium engine with no render capability is detected");
assert.match(appSource, /if \(relayChromiumMissing\(\)\) noteRelayRenderMissing\(\);/,
  "every page load checks whether the selected Chromium engine can actually render");
assert.match(appSource, /Relay Chromium is selected, but this relay cannot render pages/,
  "the visitor is told the Chromium engine is running through the relay proxy");
assert.match(appSource, /if \(relayRenderMissingNotice\.has\(key\)\) return;/,
  "the notice is said once per relay, not on every page");
assert.match(relaySource, /if \(job && job\.kind === "render"\) return renderPage\(job\);/,
  "the relay program handles a render job");
assert.match(relaySource, /const caps = \["download", "open", "share"\];\n  if \(BROWSER_MODE\) \{[\s\S]*?const embedded = renderBridgeTarget\(\);[\s\S]*?const external = !browserDisabled && \(browserState \|\| findBrowser\(\)\);[\s\S]*?if \(external\) caps\.push\("render", "act"\);\n    else if \(embedded\) caps\.push\("render"\);/,
  "the relay offers the disk, renders with its embedded browser, and only acts with the external one");

console.log("Relay render checks passed");
