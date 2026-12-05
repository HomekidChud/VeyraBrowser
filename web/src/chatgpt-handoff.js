const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com|auth\.openai\.com|chatgpt\.site)$/i;

export function isChatGPTFlowHost(value) {
  const raw = String(value || "");
  let host = raw;
  try { host = new URL(raw).hostname; } catch {}
  host = host.toLowerCase().replace(/\.$/, "");
  return CHATGPT_HOST.test(host);
}

// Automatic mode starts on Fast Proxy and hands off to the Browser Lane only
// when the proxy is challenged or fails to render a usable ChatGPT page.
// A warm pass remains in the background and never takes over an active tab.
export const CHATGPT_LANE = "proxy-first";
export const CHATGPT_WARM_DEFAULT_MS = 10 * 60 * 1000;
export const CHATGPT_WARM_MIN_MS = 60 * 1000;

export function chatGptWarmInterval(overrideMs) {
  const value = Number(overrideMs);
  if (Number.isFinite(value) && value > 0) return Math.max(CHATGPT_WARM_MIN_MS, value);
  return CHATGPT_WARM_DEFAULT_MS;
}

// A warm pass is only useful when the tab is on the proxy (Chromium already
// holds the cookies otherwise) and the browser lane has nothing better to do
// with the tab.
export function chatGptWarmDue(tab, { now = Date.now(), intervalMs = CHATGPT_WARM_DEFAULT_MS } = {}) {
  if (!tab || !tab.url || !isChatGPTFlowHost(tab.url)) return false;
  if (tab.browserSessionId || tab.chatGptWarmInFlight || tab.view !== "page") return false;
  const last = Number(tab.chatGptWarmedAt) || 0;
  return now - last >= intervalMs;
}
