import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CHATGPT_LANE, CHATGPT_WARM_DEFAULT_MS, CHATGPT_WARM_MIN_MS, chatGptWarmDue, chatGptWarmInterval, isChatGPTFlowHost } from "../web/src/chatgpt-handoff.js";

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");

test("ChatGPT and supported OpenAI login hosts are recognized without suffix spoofing", () => {
  for (const host of ["chatgpt.com", "www.chatgpt.com", "chat.openai.com", "auth.openai.com", "login.chatgpt.site", "https://chatgpt.com/c/abc"]) {
    assert.equal(isChatGPTFlowHost(host), true, host);
  }
  for (const host of ["evilchatgpt.com", "chatgpt.com.example.org", "openai.com", "example.com"]) {
    assert.equal(isChatGPTFlowHost(host), false, host);
  }
});

test("automatic ChatGPT mode prefers an enabled Browser Lane, including for guests", () => {
  assert.equal(CHATGPT_LANE, "lane-when-available");
  const hostNeeds = appSource.slice(appSource.indexOf("function hostNeedsRealBrowser"), appSource.indexOf("function isCheckThenProxyHost"));
  assert.doesNotMatch(hostNeeds, /isChatGPTFlowHost\(url\)\) return true/);
  const capability = appSource.slice(appSource.indexOf("async function capability(url)"), appSource.indexOf("function runtimeForTab"));
  assert.match(capability, /isChatGPTFlowHost\(url\).*await serverChromiumAvailable\(\).*return "BROWSER_ENGINE"/s);
  assert.match(capability, /if \(settings\.runtime === "proxy"\) return "FAST_PROXY"/);
  assert.ok(capability.indexOf("if (isChatGPTFlowHost(url)") < capability.indexOf("if (ephemeralSession())"));
});

test("the warm pass is periodic and clamped to a sane floor", () => {
  assert.equal(chatGptWarmInterval(0), CHATGPT_WARM_DEFAULT_MS);
  assert.equal(chatGptWarmInterval(undefined), CHATGPT_WARM_DEFAULT_MS);
  assert.equal(chatGptWarmInterval(5000), CHATGPT_WARM_MIN_MS);
  assert.equal(chatGptWarmInterval(600000), 600000);
});

test("a warm pass never takes over a tab that is already on Chromium", () => {
  const tab = { url: "https://chatgpt.com/", view: "page" };
  assert.equal(chatGptWarmDue(tab), true);
  assert.equal(chatGptWarmDue({ ...tab, browserSessionId: "bs_1" }), false);
  assert.equal(chatGptWarmDue({ ...tab, chatGptWarmInFlight: true }), false);
  assert.equal(chatGptWarmDue({ ...tab, view: "search" }), false);
  assert.equal(chatGptWarmDue({ url: "https://example.com/", view: "page" }), false);
  assert.equal(chatGptWarmDue({ ...tab, chatGptWarmedAt: Date.now() }, { intervalMs: 600000 }), false);
  assert.equal(chatGptWarmDue({ ...tab, chatGptWarmedAt: Date.now() - 700000 }, { intervalMs: 600000 }), true);
});

test("the warm pass runs in the background and leaves the proxy surface alone", () => {
  const warm = appSource.slice(appSource.indexOf("async function warmChatGptLane"), appSource.indexOf("async function stopBrowserSession"));
  assert.match(warm, /tabId: `warm-\$\{t\.id\}`/);
  assert.match(warm, /fastStart: true, captureOnNavigate: false/);
  assert.match(warm, /method: "DELETE"/);
  assert.doesNotMatch(warm, /t\.browserSessionId\s*=/);
  assert.doesNotMatch(warm, /showFrameForTab|startRemoteFrames/);
  assert.match(appSource, /scheduleChatGptWarm\(\);/);
});

test("a challenged ChatGPT proxy page still escalates to the live Chromium surface", () => {
  assert.match(appSource, /if \(blockable && !CHROMIUM_TRY_DISABLED && settings\.challengeHandoff !== false/);
  assert.match(appSource, /void routeBrowserRequired\(t, u, `\$\{u\}\|security-challenge`, "security-challenge"\)/);
});
