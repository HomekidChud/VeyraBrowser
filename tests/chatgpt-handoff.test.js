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

test("handoff requires a live Chromium session and two consecutive NORMAL samples", () => {
  const tab = { browserSessionId: "chromium-1", chatGptNormalSamples: 0, chatGptProxyHandoff: false };
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "STARTING" }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL" }), false);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://auth.openai.com/", status: "VERIFICATION_REQUIRED" }), false);
  assert.equal(tab.chatGptNormalSamples, 0);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://auth.openai.com/", status: "NORMAL" }), false);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL" }), true);
  assert.equal(tab.chatGptProxyHandoff, true);
  assert.equal(advanceChatGPTProxyHandoff(tab, { url: "https://chatgpt.com/", status: "NORMAL" }), false);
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

test("app routes OpenAI auth redirects through the same lane session and releases Chromium after handoff", () => {
  assert.match(appSource, /const sameChatGPTFlow = isChatGPTFlowHost\(tab\?\.url\) && isChatGPTFlowHost\(tab\?\.browserLaneHost\)/);
  assert.match(appSource, /advanceChatGPTProxyHandoff\(t, \{ url: s\.canonicalUrl \|\| t\.url, status: s\.status, navigationActive: s\.navigationActive \}\)/);
  assert.match(appSource, /t\.browserSessionId = ""; t\.browserMode = "FAST_PROXY"; t\.browserStatus = "CHATGPT_FAST_PROXY"/);
  assert.match(appSource, /tabProxyUrl\(t, handoffUrl, "view", laneSessionId\)/);
  assert.match(appSource, /method: "DELETE", timeoutMs: 5000/);
  assert.match(appSource, /deferProxyForChatGPT/);
});
