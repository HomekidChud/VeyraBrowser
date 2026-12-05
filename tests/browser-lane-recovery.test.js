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

test("ChatGPT stays on the fast proxy and refreshes Chromium clearance in the background", () => {
  // Proxy-first: the tab is never forced onto Chromium and the proxy frame is
  // never torn down for ChatGPT, so typing works the moment the page paints.
  assert.doesNotMatch(appSource, /deferProxyForChatGPT/);
  assert.doesNotMatch(appSource, /CHATGPT_BOOTSTRAP_TIMEOUT_MS/);
  assert.match(appSource, /const softTimeoutMs = leanFor\(url\) \? 12000 : 25000/);
  // The periodic pass opens a throwaway Chromium session beside the proxy page.
  assert.match(appSource, /async function warmChatGptLane\(t, \{ force = false \} = \{\}\)/);
  assert.match(appSource, /tabId: `warm-\$\{t\.id\}`, url: t\.url, proxySessionId: sid, fastStart: true, captureOnNavigate: false/);
  // The warm session is always released, including when the page is closed.
  assert.match(appSource, /if \(id\) \{\s*warmSessions\.delete\(id\);/);
  assert.match(appSource, /addEventListener\("pagehide", releaseBrowserSessionsOnUnload\)/);
  assert.match(appSource, /for \(const t of state\.tabs \|\| \[\]\) \{/);
  assert.match(appSource, /scheduleChatGptWarm\(\);/);
  // A warm pass never competes with an escalation for a lane slot.
  assert.match(appSource, /if \(!\(t\.lastRuntimeAckAt \|\| 0\)\) return false;/);
  // A blank proxy page still escalates to Chromium rather than stranding the tab.
  assert.match(appSource, /const chatGptBlank = isChatGPTFlowHost\(url\)/);
  assert.match(appSource, /routeBrowserRequired\(t, t\.url, `\$\{t\.url\}\|runtime-silent`, "chatgpt-runtime-silent"\)/);
});

test("remote typing buffers printable characters and accepts normal KeyboardEvent.code values", () => {
  assert.match(appSource, /pendingTypedText \+= e\.key/);
  assert.match(appSource, /typingTimer = setTimeout\(flushTypedText, 18\)/);
  assert.match(appSource, /e\.key\.length === 1 && !e\.ctrlKey && !e\.metaKey && !e\.altKey/);
  assert.doesNotMatch(appSource, /e\.key\.length === 1 && !e\.code/);
});
