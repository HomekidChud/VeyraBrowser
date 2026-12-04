import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { canRecoverExpiredBrowserLane } from "../web/src/browser-lane-recovery.js";

const now = 10_000;
const tab = { browserSessionId: "browser", browserLaneSessionId: "lane" };
const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");

test("an expired browser-lane owner can be replaced while the primary Veyra session is active", () => {
  assert.equal(canRecoverExpiredBrowserLane(tab, { id: "primary", expiresAt: now + 1 }, now), true);
  assert.equal(canRecoverExpiredBrowserLane(tab, { id: "primary", expiresAt: Infinity }, now), true);
});

test("lane recovery is blocked when the primary session or browser tab is unavailable", () => {
  assert.equal(canRecoverExpiredBrowserLane(tab, { id: "primary", expiresAt: now }, now), false);
  assert.equal(canRecoverExpiredBrowserLane(tab, { id: "primary", expiresAt: now - 1 }, now), false);
  assert.equal(canRecoverExpiredBrowserLane(tab, null, now), false);
  assert.equal(canRecoverExpiredBrowserLane({ browserLaneSessionId: "lane" }, { id: "primary", expiresAt: now + 1 }, now), false);
  assert.equal(canRecoverExpiredBrowserLane({ browserSessionId: "browser" }, { id: "primary", expiresAt: now + 1 }, now), false);
});

test("the remote browser poll recovers SESSION_EXPIRED through the guarded lane-recovery helper", () => {
  assert.match(appSource, /if \(e\.code === "SESSION_EXPIRED" && t\.browserLaneSessionId\)\s*\{\s*if \(await recoverExpiredBrowserLaneSession\(t, expectedId\)\) return;/);
  assert.match(appSource, /await openBrowserSession\(t, url, \{ background: true \}, current\)/);
});

test("ChatGPT and supported OpenAI aliases start Chromium without competing with a proxy page load", () => {
  assert.match(appSource, /const deferProxyForChatGPT = isChatGPTFlowHost\(url\)/);
  assert.match(appSource, /if \(isChatGPTFlowHost\(url\)\) return true;/);
  assert.match(appSource, /if \(deferProxyForChatGPT\) \{\s*t\.browserMode = "BROWSER_ENGINE";\s*frameFor\(t\)\?\.remove\(\);/);
  // A cold lane start plus the create request can exceed 12s, so ChatGPT gets
  // its own longer bootstrap budget instead of failing over mid-create.
  assert.match(appSource, /const softTimeoutMs = deferProxyForChatGPT \? CHATGPT_BOOTSTRAP_TIMEOUT_MS : leanFor\(url\) \? 12000 : 25000/);
  assert.match(appSource, /if \(t\.browserStart\) return;/);
  assert.match(appSource, /return switchToFastProxy\(t, url, session, t\.failoverReason\)/);
});

test("remote typing buffers printable characters and accepts normal KeyboardEvent.code values", () => {
  assert.match(appSource, /pendingTypedText \+= e\.key/);
  assert.match(appSource, /typingTimer = setTimeout\(flushTypedText, 18\)/);
  assert.match(appSource, /e\.key\.length === 1 && !e\.ctrlKey && !e\.metaKey && !e\.altKey/);
  assert.doesNotMatch(appSource, /e\.key\.length === 1 && !e\.code/);
});
