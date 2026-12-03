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
