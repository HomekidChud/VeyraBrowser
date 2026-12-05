// Some sites answer the proxy with a Cloudflare check and never get past it:
// the check needs a real browser, and the proxy is not one. With a relay
// connected the visitor's traffic already leaves from their own machine, so a
// tab can load the site directly instead — same network path, no proxy in the
// middle, and the check runs normally.
//
// Direct loading is opt-in per host after the first challenge, and it stays off
// entirely without a relay, because then a direct load would expose the
// visitor's own address instead of Veyra's.

const HOST_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;

export function siteHostKey(url) {
  let host = "";
  try { host = new URL(String(url || "")).hostname.toLowerCase(); } catch { return ""; }
  host = host.replace(/^www\./, "");
  return HOST_RE.test(host) ? host : "";
}

export function shouldLoadDirectly({ url, sites, relayConnected = false, enabled = true } = {}) {
  if (!enabled || !relayConnected) return false;
  const host = siteHostKey(url);
  if (!host) return false;
  return Array.isArray(sites) && sites.includes(host);
}

export function rememberDirectSite(sites, host, limit = 40) {
  const list = (Array.isArray(sites) ? sites : []).filter(name => typeof name === "string" && name);
  const key = String(host || "").toLowerCase().replace(/^www\./, "");
  if (!key) return list;
  return [key, ...list.filter(name => name !== key)].slice(0, Math.max(1, limit));
}

export function challengeDirectEligible({ kind, relayConnected = false, enabled = true } = {}) {
  if (!enabled || !relayConnected) return false;
  return kind === "cloudflare" || kind === "turnstile";
}
