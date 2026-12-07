// The Windows launcher cannot read this page, and copying a relay code by hand
// is the step people skip. So the launcher opens the app with a loopback port
// and a one-time token: `?veyra-relay-bridge=<port>&veyra-relay-token=<token>`.
// The app posts this session's relay credentials to that port, and the launcher
// starts the relay with them. The token belongs to a single launch, so only the
// launcher that opened this tab can receive the credentials.

const TOKEN_RE = /^[A-Za-z0-9_-]{16,120}$/;

export function readRelayBridge(search = "") {
  let params;
  try { params = new URLSearchParams(String(search || "")); } catch { return null; }
  const port = Number(params.get("veyra-relay-bridge"));
  const token = String(params.get("veyra-relay-token") || "");
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null;
  if (!TOKEN_RE.test(token)) return null;
  return { port, token };
}

export async function sendRelayToLocalBridge(bridge, credentials, { timeoutMs = 8000 } = {}) {
  const code = String(credentials?.code || "");
  const secret = String(credentials?.secret || "");
  if (!code || !secret || !bridge?.port || !bridge?.token) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    const response = await fetch(`http://127.0.0.1:${bridge.port}/pair?token=${encodeURIComponent(bridge.token)}`, {
      method: "POST", mode: "cors", credentials: "omit", cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, secret }),
      signal: controller.signal
    });
    return response.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
