const CHATGPT_HOST = /(^|\.)(chatgpt\.com|chat\.openai\.com|auth\.openai\.com|chatgpt\.site)$/i;

export function isChatGPTFlowHost(value) {
  const raw = String(value || "");
  let host = raw;
  try { host = new URL(raw).hostname; } catch {}
  host = host.toLowerCase().replace(/\.$/, "");
  return CHATGPT_HOST.test(host);
}

// ChatGPT is an authenticated single-page app. Proxying its document produced a
// cookie-less shell that could never type or send a message, and handing the tab
// off as soon as Chromium settled meant the composer was never reachable. These
// hosts therefore stay on the streamed Chromium lane for the life of the tab:
// the surface paints real frames and every keystroke is forwarded through the
// same input route every other Chromium tab uses.
export const CHATGPT_LANE = "chromium";
