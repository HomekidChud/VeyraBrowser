import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CHATGPT_LANE, isChatGPTFlowHost } from "../web/src/chatgpt-handoff.js";

const appSource = fs.readFileSync(new URL("../web/src/app.js", import.meta.url), "utf8");

test("ChatGPT and supported OpenAI login hosts are recognized without suffix spoofing", () => {
  for (const host of ["chatgpt.com", "www.chatgpt.com", "chat.openai.com", "auth.openai.com", "login.chatgpt.site", "https://chatgpt.com/c/abc"]) {
    assert.equal(isChatGPTFlowHost(host), true, host);
  }
  for (const host of ["evilchatgpt.com", "chatgpt.com.example.org", "openai.com", "example.com"]) {
    assert.equal(isChatGPTFlowHost(host), false, host);
  }
});

test("ChatGPT hosts are pinned to the streamed Chromium lane", () => {
  assert.equal(CHATGPT_LANE, "chromium");
  assert.match(appSource, /if \(isChatGPTFlowHost\(url\)\) return true;/);
});

test("the Chromium surface is never skipped for ChatGPT", () => {
  // The early return in startRemoteFrames left ChatGPT with no painted surface
  // and no focus target, so the composer could not be typed into at all.
  assert.doesNotMatch(appSource, /Preparing \$\{?hostOf/);
  assert.doesNotMatch(appSource, /if \(isChatGPTFlowHost\(t\.url\)\) \{\s*const label/);
  assert.match(appSource, /function startRemoteFrames\(t\) \{\s*\n\s*if \(document\.hidden \|\| !isRemote\(t\) \|\| t !== activeTab\(\) \|\| t\.view !== "page"\) return;/);
  assert.match(appSource, /remoteFrames\?\.start\(id, t\.browserLaneSessionId \|\| t\.sessionId/);
});

test("ChatGPT keeps its Chromium session instead of handing off to the proxy renderer", () => {
  assert.doesNotMatch(appSource, /advanceChatGPTProxyHandoff/);
  assert.doesNotMatch(appSource, /chatGptHandoffToFastProxy/);
  assert.doesNotMatch(appSource, /CHATGPT_FAST_PROXY/);
  assert.doesNotMatch(appSource, /CHATGPT_CHROMIUM_DEADLINE_MS/);
  // Deferring the proxy document is still right: the Chromium lane is the only
  // surface, so the proxy must not race it for the same lane CPU.
  assert.match(appSource, /const deferProxyForChatGPT = isChatGPTFlowHost\(url\)/);
  assert.match(appSource, /const softTimeoutMs = deferProxyForChatGPT \? CHATGPT_BOOTSTRAP_TIMEOUT_MS/);
  // Screenshots are the only source of frames on a cold lane, so they must be
  // captured for ChatGPT like any other streamed page.
  assert.match(appSource, /captureOnNavigate: true/);
});

test("Enter and text keystrokes are forwarded to the remote page", () => {
  // OpenAI's composer submits on the Enter keydown and only accepts text that
  // arrives as real input events, which is what the input route replays.
  assert.match(appSource, /send\(\{ type: "key", key \}\)/);
  assert.match(appSource, /send\(\{ type: "type", text \}\)/);
  assert.match(appSource, /if \(payload\.type !== "type" && pendingTypedText\) flushTypedText\(\);/);
});
