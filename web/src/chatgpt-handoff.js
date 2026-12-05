const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com|auth\.openai\.com|chatgpt\.site)$/i;

export function isChatGPTFlowHost(value) {
  const raw = String(value || "");
  let host = raw;
  try { host = new URL(raw).hostname; } catch {}
  host = host.toLowerCase().replace(/\.$/, "");
  return CHATGPT_HOST.test(host);
}

// ChatGPT is served through the fast proxy by default: it is an ordinary bypass
// page load and that lane is much quicker than a cold Chromium start. Chromium
// is used deliberately, not constantly: a background pass clears the Cloudflare
// check and exports its cookies into the tab's proxy session every so often, and
// the tab escalates to the live streamed surface when the proxy itself is
// challenged. A warm pass never takes over a tab that is already chatting.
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
