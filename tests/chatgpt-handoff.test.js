import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { advanceChatGPTProxyHandoff, isChatGPTFlowHost } from "../web/src/chatgpt-handoff.js";

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");

test("ChatGPT and supported OpenAI login hosts are recognized without suffix spoofing", () => {
  for (const host of ["chatgpt.com", "www.chatgpt.com", "chat.openai.com", "auth.openai.com", "login.chatgpt.site"]) {
    assert.equal(isChatGPTFlowHost(host), true, host);
  }
  for (const host of ["evilchatgpt.com", "chatgpt.com.example.org", "openai.com", "example.com"]) {
    assert.equal(isChatGPTFlowHost(host), false, host);
  }
});

test("handoff needs two consecutive settled NORMAL samples and never waits for a frame", () => {
  const tab = { browserSessionId: "chromium-1", chatGptNormalSamples: 0, chatGptProxyHandoff: false };
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "STARTING" }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL", navigationActive: true }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL" }), false);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://auth.openai.com/", status: "VERIFICATION_REQUIRED" }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://auth.openai.com/", status: "NORMAL" }), false);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL" }), true);
  assert.equal(tab.chatGptProxyHandoff, true);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL" }), false);
});

test("a failed Chromium navigation blocks the handoff instead of exporting a blank page", () => {
  const tab = { browserSessionId: "chromium-1", chatGptNormalSamples: 1, chatGptProxyHandoff: false };
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com", status: "NORMAL", navigationFailed: true }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
});

test("handoff does not trigger for non-ChatGPT hosts or after the browser session is gone", () => {
  assert.equal(advanceChatGPTProxyHandoff({ browserSessionId: "chromium" }, { url: "https://example.com", status: "NORMAL" }), false);
  assert.equal(advanceChatGPTProxyHandoff({ browserSessionId: "", chatGptNormalSamples: 1 }, { url: "https://chatgpt.com", status: "NORMAL" }), false);
  assert.equal(advanceChatGPTProxyHandoff({ browserSessionId: "chromium", chatGptProxyHandoff: true }, { url: "https://chatgpt.com", status: "NORMAL" }), false);
});

test("handoff waits until Chromium navigation and cookie export have completed", () => {
  const tab = { browserSessionId: "chromium-1", chatGptNormalSamples: 0, chatGptProxyHandoff: false };
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com", status: "NORMAL", navigationActive: true }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com", status: "NORMAL", navigationActive: false }), false);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com", status: "NORMAL", navigationActive: false }), true);
});

test("app defers all ChatGPT flow hosts and waits for the Fast Proxy document before releasing Chromium", () => {
  assert.match(appSource, /const sameChatGPTFlow = isChatGPTFlowHost\(tab\?\.url\) && isChatGPTFlowHost\(tab\?\.browserLaneHost\)/);
  assert.match(appSource, /const deferProxyForChatGPT = isChatGPTFlowHost\(url\)/);
  assert.match(appSource, /navigationActive: s\.navigationActive !== false/);
  assert.match(appSource, /navigationFailed: s\.navigationFailed === true/);
  assert.match(appSource, /t\.chatGptProxyHandoffPending = \{ browserId, frame, laneSessionId, url: handoffUrl, pageLoad: t\.pageLoad, timeout: 0 \}/);
  assert.match(appSource, /finishChatGptProxyHandoff\(t, frameFor\(t\), d\)/);
  assert.match(appSource, /String\(ready\.sessionId \|\| ""\) !== pending\.laneSessionId/);
  assert.match(appSource, /canonical\(ready\.pageUrl\) !== canonical\(pending\.url\)/);
  assert.match(appSource, /t\.browserSessionId = ""; t\.browserMode = "FAST_PROXY"; t\.browserStatus = "CHATGPT_FAST_PROXY"/);
  assert.match(appSource, /tabProxyUrl\(t, handoffUrl, "view", laneSessionId\)/);
  assert.match(appSource, /if \(isChatGPTFlowHost\(t\.url\)\) \{\s*const label = \$\("remoteLoading"\)/);
  assert.match(appSource, /const softTimeoutMs = deferProxyForChatGPT \? CHATGPT_BOOTSTRAP_TIMEOUT_MS/);
  assert.match(appSource, /captureOnNavigate: !isChatGPTFlowHost\(browserUrl\)/);
  assert.match(appSource, /function isVeyraFrameOrigin\(origin\)/);
  assert.match(appSource, /function tabFrameOrigin\(tab\)/);
  assert.match(appSource, /method: "DELETE", timeoutMs: 5000/);
  assert.match(appSource, /waiting for the Fast Proxy document before releasing Chromium/);
});
