const GOOGLE_ACCOUNTS_HOST = "accounts.google.com";

function parsedUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url : null;
  } catch { return null; }
}

export function isGoogleAccountsUrl(value) {
  return parsedUrl(value)?.hostname.toLowerCase() === GOOGLE_ACCOUNTS_HOST;
}

export function googleAuthRedirectComplete(currentUrl, expectedOrigin = "") {
  const current = parsedUrl(currentUrl);
  if (!current || isGoogleAccountsUrl(current.href)) return false;
  if (expectedOrigin) {
    try { return current.origin === new URL(expectedOrigin).origin; } catch { return false; }
  }
  // Without a relying-party origin, do not guess that a generic Google page is
  // an authenticated redirect. This prevents an Accounts page reload from
  // being mistaken for success and leaking an incomplete state to the proxy.
  return !/(^|\.)google\.com$/i.test(current.hostname);
}

export function createGoogleAuthFlow({ startUrl, returnOrigin = "" } = {}) {
  return {
    provider: "Google",
    phase: "CHROMIUM_SIGN_IN",
    startUrl: String(startUrl || ""),
    returnOrigin: String(returnOrigin || ""),
    validationAttempts: 0,
    handoffs: 0,
    completed: false
  };
}

export function advanceGoogleAuthFlow(flow, { url, browserStatus } = {}) {
  if (!flow || flow.provider !== "Google") return flow;
  const next = { ...flow };
  if (next.phase === "CHROMIUM_SIGN_IN" && browserStatus === "NORMAL" && googleAuthRedirectComplete(url, next.returnOrigin)) {
    next.phase = "FAST_PROXY_HANDOFF";
    next.completed = true;
    next.handoffs += 1;
  } else if (next.phase === "FAST_PROXY_HANDOFF") {
    next.phase = "CHROMIUM_VALIDATION";
    next.validationAttempts += 1;
  } else if (next.phase === "CHROMIUM_VALIDATION" && browserStatus === "NORMAL") {
    next.phase = "FAST_PROXY";
  }
  return next;
}

export const GOOGLE_AUTH_PHASES = Object.freeze({
  CHROMIUM_SIGN_IN: "CHROMIUM_SIGN_IN",
  FAST_PROXY_HANDOFF: "FAST_PROXY_HANDOFF",
  CHROMIUM_VALIDATION: "CHROMIUM_VALIDATION",
  FAST_PROXY: "FAST_PROXY"
});
