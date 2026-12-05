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
