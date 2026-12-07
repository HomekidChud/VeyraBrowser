/**
 * Veyra Relay — when a security check should not become a Chromium switch.
 *
 * A check like Cloudflare's is usually refused because of the address the
 * request came from. The Chromium lane runs on VeyraServer, so it reaches the
 * site from that same address and meets the same check; the tab then bounces
 * between the proxy and Chromium, reloading each time. A paired relay is the
 * one path that actually changes the address, so while it is connected the
 * challenged host stays on Fast Proxy and the relay carries it.
 */
export function keepProxyWithRelay({ relayConnected, reason } = {}) {
  if (!relayConnected) return false;
  return /^security-(?:check|challenge)$/.test(String(reason || ""));
}

/**
 * May this tab use the hosted Chromium lane?
 *
 * No, while a relay carries the session. The browser lane is a separate
 * deployment, with its own address and its own session store: it cannot see
 * this browser's relay, so a page it renders was fetched from Veyra's network
 * again. That is the one thing the relay exists to prevent, and for a site that
 * refused Veyra the lane produces a page that cannot load at all — the tab sits
 * on "Starting Chromium…" while the relay's own copy was already fine.
 */
export function browserLaneAllowed({ relayConnected } = {}) {
  return !relayConnected;
}

/**
 * What to do when a page asks for a real browser while a relay carries the
 * session. Hosted Chromium would answer from Veyra's address, and a plain fetch
 * cannot run the page at all, so the only correct renderer is the visitor's own
 * browser reached through the relay.
 *
 * Returns "render" when the relay should load the document itself, "outdated"
 * when the running relay program cannot render yet (the tab stays on Fast Proxy
 * and the visitor is told to update it), and "stay" for requests that were only
 * a hint and never needed a renderer.
 */
export function relayRenderDecision({
  relayOnly, renderCapable, reason, explicitBrowser, hostNeedsBrowser, alreadyTried
} = {}) {
  if (!relayOnly) return "stay";
  const wantsRenderer = /^security-(?:check|challenge)$/.test(String(reason || ""))
    || !!explicitBrowser || !!hostNeedsBrowser;
  if (!wantsRenderer) return "stay";
  if (alreadyTried) return "stay";
  return renderCapable ? "render" : "outdated";
}
