const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com|auth\.openai\.com|chatgpt\.site)$/i;

export function isChatGPTFlowHost(value) {
  const raw = String(value || "");
  let host = raw;
  try { host = new URL(raw).hostname; } catch {}
  host = host.toLowerCase().replace(/\.$/, "");
  return CHATGPT_HOST.test(host);
}

// Require two consecutive NORMAL observations so a transient pre-navigation
// status cannot hand off before Chromium has completed the challenge/bootstrap.
export function advanceChatGPTProxyHandoff(tab, { url, status, navigationActive = false, paintReady = false } = {}) {
  if (!tab || !tab.browserSessionId || tab.chatGptProxyHandoff || !isChatGPTFlowHost(url)) return false;
  if (status !== "NORMAL" || navigationActive || !paintReady) {
    tab.chatGptNormalSamples = 0;
    return false;
  }
  tab.chatGptNormalSamples = Math.min(2, (Number(tab.chatGptNormalSamples) || 0) + 1);
  if (tab.chatGptNormalSamples < 2) return false;
  tab.chatGptProxyHandoff = true;
  return true;
}
