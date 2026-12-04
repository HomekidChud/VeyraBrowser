const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com|auth\.openai\.com|chatgpt\.site)$/i;

export function isChatGPTFlowHost(value) {
  const raw = String(value || "");
  let host = raw;
  try { host = new URL(raw).hostname; } catch {}
  host = host.toLowerCase().replace(/\.$/, "");
  return CHATGPT_HOST.test(host);
}

// Require two consecutive settled observations so a transient pre-navigation
// status cannot hand off before Chromium has completed the challenge/bootstrap.
//
// Chromium's job here is only to clear the bot check and export cookies to the
// lane's proxy session. Demanding a painted JPEG first was the reason the tab
// stayed blank: on a 0.15-CPU lane the screencast often never emits a frame and
// the screenshot path times out twice, so "painted" never became true and the
// handoff never fired. Cookie export finishes before navigationActive clears,
// so that is the readiness contract we rely on.
export function advanceChatGPTProxyHandoff(tab, { url, status, navigationActive = false, navigationFailed = false } = {}) {
  if (!tab || !tab.browserSessionId || tab.chatGptProxyHandoff || !isChatGPTFlowHost(url)) return false;
  if (status !== "NORMAL" || navigationActive || navigationFailed) {
    tab.chatGptNormalSamples = 0;
    return false;
  }
  tab.chatGptNormalSamples = Math.min(2, (Number(tab.chatGptNormalSamples) || 0) + 1);
  if (tab.chatGptNormalSamples < 2) return false;
  tab.chatGptProxyHandoff = true;
  return true;
}
