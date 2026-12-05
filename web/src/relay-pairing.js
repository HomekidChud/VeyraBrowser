// The relay prints a pairing link as `<server>/relay#code=…&secret=…`. That
// page cannot redirect on the server, because a fragment never reaches it, so
// it hands the browser to the app as `#relay=<code>&secret=<secret>`. This is
// the only place that reads that fragment: the pairing is taken from the URL,
// the URL is cleaned so a refresh cannot replay it, and the rest of the app
// works from the value in memory.

const CODE_RE = /^[A-Za-z0-9_-]{12,64}$/;
export const RELAY_PAIRING_TAG = "#relay=";

export function readRelayPairing(hash = "") {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw.startsWith("relay=")) return null;
  let params;
  try { params = new URLSearchParams(raw); } catch { return null; }
  const code = String(params.get("relay") || "").trim();
  const secret = String(params.get("secret") || "").trim();
  if (!CODE_RE.test(code) || secret.length < 16) return null;
  return { code, secret };
}

export function pairingUrl(appUrl, pairing) {
  const code = String(pairing?.code || "").trim();
  const secret = String(pairing?.secret || "").trim();
  if (!CODE_RE.test(code) || secret.length < 16) return "";
  return `${String(appUrl || "").split("#")[0]}${RELAY_PAIRING_TAG}${encodeURIComponent(code)}&secret=${encodeURIComponent(secret)}`;
}
