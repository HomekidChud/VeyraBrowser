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
